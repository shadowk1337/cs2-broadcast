const fs=require('node:fs');
const path=require('node:path');
for(const f of ['outputs/bo3.json','outputs/intermission/bo3-overlay.js','outputs/cs-hud-v2.7.0/cs-hud/userspace/theme.json']){
  const dst=path.join(__dirname,f);
  if(!fs.existsSync(dst))fs.copyFileSync(dst.replace(/\.(js|json)$/,'.example.$1'),dst,fs.constants.COPYFILE_EXCL);
}
console.log('Local templates ready. Set rosters and match ID before live use.');
