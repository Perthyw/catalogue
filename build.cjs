const fs=require('fs');fs.mkdirSync('public',{recursive:true});for(const f of ['index.html','studio.html','cover.webp','silver.webp','placeholder.webp','catalogue-share.jpg','recommended.png','recommended-stars.svg'])fs.copyFileSync(f,'public/'+f);fs.cpSync('img','public/img',{recursive:true});fs.copyFileSync('node_modules/page-flip/dist/js/page-flip.browser.js','public/page-flip.browser.js');
fs.copyFileSync('node_modules/sortablejs/Sortable.min.js','public/sortable.min.js');

