// Draws the PNG icons from icons/icon.svg. Usage: node tools/make_icons.cjs  (needs playwright)
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
(async () => {
    const root = path.join(__dirname, ".."), svg = fs.readFileSync(root + "/www/icons/icon.svg", "utf8"), b = await chromium.launch(), p = await b.newPage();
    const shot = async (file, size, body, clear) => { fs.mkdirSync(path.dirname(file), { recursive: true }); await p.setViewportSize({ width: size, height: size }); await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${body}`); await p.screenshot({ path: file, omitBackground: !!clear }); };
    for (const s of [192, 512]) await shot(`${root}/www/icons/icon-${s}.png`, s, svg);
    const res = root + "/android/app/src/main/res";
    if (fs.existsSync(res)) for (const [d, k] of [["mdpi", 1], ["hdpi", 1.5], ["xhdpi", 2], ["xxhdpi", 3], ["xxxhdpi", 4]]) {
        await shot(`${res}/mipmap-${d}/ic_launcher.png`, 48 * k, `<div style="border-radius:22%;overflow:hidden">${svg}</div>`, true);
        await shot(`${res}/mipmap-${d}/ic_launcher_round.png`, 48 * k, `<div style="border-radius:50%;overflow:hidden">${svg}</div>`, true);
        await shot(`${res}/mipmap-${d}/ic_launcher_foreground.png`, 108 * k, svg.replace(/<rect[^>]*>/, "").replace('viewBox="0 0 512 512"', 'viewBox="-60 -60 632 632"'), true);
    }
    await b.close();
})();
