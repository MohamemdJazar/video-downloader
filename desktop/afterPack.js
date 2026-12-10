const path = require('path');
exports.default = async (ctx) => {
  const { rcedit } = await import('rcedit');
  const exe = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.exe');
  await rcedit(exe, { icon: path.join(__dirname, 'build', 'icon.ico') });
};
