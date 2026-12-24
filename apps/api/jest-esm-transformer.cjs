const ts = require('typescript');
const { createHash } = require('node:crypto');
module.exports = {
  getCacheKey(source, filename, options) {
    return createHash('sha256').update('esm-transform-v2').update(source)
      .update(filename).update(options.configString).digest('hex');
  },
  process(source, filename) {
    if (!/(^|\n)\s*(import\s|export\s)/m.test(source)) return { code: source };
    return { code: ts.transpileModule(source, { fileName: filename, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, allowJs: true, esModuleInterop: true,
    } }).outputText.replace(/import\.meta\.url/g, "require('node:url').pathToFileURL(__filename).href") };
  },
};
