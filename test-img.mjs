const url = 'https://en.wikipedia.org/wiki/Special:FilePath/Affleck09TheCompanyMen%20-%20Crop.jpg';
const res = await fetch(url, { method: 'HEAD', redirect: 'follow' });
console.log('en.wikipedia.org status:', res.status);

const origUrl = 'https://commons.wikimedia.org/wiki/Special:FilePath/Affleck09TheCompanyMen%20-%20Crop.jpg';
const res2 = await fetch(origUrl, { method: 'HEAD', redirect: 'follow' });
console.log('commons.wikimedia.org status:', res2.status);
