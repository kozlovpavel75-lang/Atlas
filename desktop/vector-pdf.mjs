const points = value => Number(value.toFixed(4)) + 'pt';

export function printDocument(pages) {
  if (!Array.isArray(pages) || !pages.length || pages.length > 48) throw Error('Некоректна кількість сторінок PDF');
  const {pw, ph} = pages[0] ?? {};
  let size = 0;
  const body = pages.map(page => {
    const {x, y, w, h, svg} = page ?? {};
    if (![pw, ph, x, y, w, h].every(Number.isFinite) || pw <= 0 || ph <= 0 || pw > 2000 || ph > 2000
      || page.pw !== pw || page.ph !== ph || x < 0 || y < 0 || w <= 0 || h <= 0
      || x+w > pw+.001 || y+h > ph+.001 || typeof svg !== 'string' || !svg.startsWith('<svg ')) {
      throw Error('Некоректна геометрія сторінки PDF');
    }
    size += Buffer.byteLength(svg);
    if (size > 24 * 1024 * 1024) throw Error('Векторний PDF обмежено 24 МіБ вхідної графіки');
    const data = Buffer.from(svg).toString('base64');
    // SVG is an image, so document navigation, external references and script are inactive.
    return '<section><img alt="" src="data:image/svg+xml;base64,' + data
      + '" style="left:' + points(x) + ';top:' + points(y) + ';width:' + points(w) + ';height:' + points(h) + '"></section>';
  });
  return '<!doctype html><html lang="uk"><meta charset="utf-8"><title>ATLAS</title>'
    + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">'
    + '<style>@page{size:' + points(pw) + ' ' + points(ph) + ';margin:0}body{margin:0}'
    + 'section{position:relative;height:' + points(ph-.5) + ';break-after:page;overflow:hidden}'
    + 'section:last-child{break-after:auto}img{position:absolute;display:block}</style>'
    + '<body>' + body.join('') + '</body></html>';
}
