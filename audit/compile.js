import {createHash} from 'node:crypto';
import {copyFile, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {rollup} from 'rollup';
import {minify} from 'terser';

const assets = fileURLToPath(new URL('../browser/', import.meta.url));
export const destination = fileURLToPath(new URL('../dist/', import.meta.url));

function hash(code) {
  return createHash('sha256').update(code).digest('hex');
}

export async function compile(target = destination) {
  const project = await rollup({input: join(assets, 'start.js')});
  const table = {};
  try {
    for (const mode of ['single', 'split']) {
      const dir = join(target, mode);
      await rm(dir, {recursive: true, force: true});
      await mkdir(join(dir, 'chunks'), {recursive: true});
      const result = await project.generate({
        dir, format: 'es', inlineDynamicImports: mode === 'single',
        entryFileNames: 'start.js', chunkFileNames: 'chunks/[name]-[hash].js',
      });
      for (const item of result.output) {
        if (item.type === 'chunk') {
          const {code} = await minify(item.code, {module: true, compress: true, mangle: true});
          item.code = code;
        }
        await writeFile(join(dir, item.fileName), item.type === 'chunk' ? item.code : item.source);
      }
      for (const file of ['index.html', 'terrain.css']) await copyFile(join(assets, file), join(dir, file));
      table[mode] = result.output.filter(item => item.type === 'chunk').map(item => ({
        file: item.fileName, entry: item.isEntry, lazy: item.isDynamicEntry,
        source: item.facadeModuleId?.split('/').at(-1), size: Buffer.byteLength(item.code),
        gzip: gzipSync(item.code).length, digest: hash(item.code),
        dependencies: item.imports, deferred: item.dynamicImports,
      }));
    }
  } finally {
    await project.close();
  }
  await writeFile(join(target, 'build-profile.json'), JSON.stringify(table, null, 2));
  return table;
}

export async function readProfile(target = destination) {
  const table = JSON.parse(await readFile(join(target, 'build-profile.json'), 'utf8'));
  for (const mode of ['single', 'split']) {
    const filenames = table[mode].map(item => item.file);
    if (new Set(filenames).size !== filenames.length || !filenames.includes('start.js')) {
      throw new Error('构建清单缺少唯一入口');
    }
    for (const file of table[mode]) {
      if (!/^(?:chunks\/)?[\w-]+\.js$/u.test(file.file)) throw new Error('构建路径错误');
      const bytes = await readFile(join(target, mode, file.file));
      if (hash(bytes) !== file.digest || file.size !== bytes.length) throw new Error('构建校验失败 ' + file.file);
    }
  }
  return table;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const builds = await compile();
  for (const [mode, files] of Object.entries(builds)) {
    console.log(JSON.stringify({mode, files: files.length, bytes: files.reduce((all, file) => all + file.size, 0)}));
  }
}
