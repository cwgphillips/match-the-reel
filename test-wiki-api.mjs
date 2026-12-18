const title = 'Batman_(1989_film)';
const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=pageimages&format=json&pithumbsize=500`;
const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
const data = await res.json();
console.log(JSON.stringify(data, null, 2));
