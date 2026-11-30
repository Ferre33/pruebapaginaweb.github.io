from pathlib import Path
from lxml import html,etree
from urllib.parse import urlsplit,unquote,urljoin
import json,runpy
cfg=runpy.run_path(str(Path(__file__).with_name('build-seo.py')))
root=cfg['ROOT']; pages=cfg['PAGES'];origin=cfg['ORIGIN'];urls=[]
for page in pages:
 for lang in ('es','en'):
    file=root/(('en/' if lang=='en' else '')+page);doc=html.parse(str(file));url=origin+cfg['route'](page,lang);urls.append(url)
    assert len(doc.xpath('//h1'))==1,file
    assert doc.xpath('string(/html/@lang)')==lang,file
    assert doc.xpath('//link[@rel="canonical"]/@href')==[url],file
    assert len(doc.xpath('//link[@hreflang]'))==3,file
    assert len(doc.xpath('//meta[@name="description"]'))==1,file
    assert len(doc.xpath('//title'))==1,file
    title=pages[page][0 if lang=='es' else 1]
    assert doc.xpath('string(//title)')==title,file
    assert doc.xpath('//meta[@property="og:title"]/@content')==[title],file
    assert doc.xpath('//meta[@name="twitter:title"]/@content')==[title],file
    assert not doc.xpath('//h1[not(normalize-space())]|//h2[not(normalize-space())]'),file
    for s in doc.xpath('//script[@type="application/ld+json"]/text()'):json.loads(s)
    graph=json.loads(doc.xpath('string(//script[@id="seo-schema"])'))['@graph']
    org=next(x for x in graph if x['@type']=='Organization')
    assert org['legalName']=='BEBEPUNT COOP. V.' and org['address']['addressLocality']=='Ayora',file
    assert org['address']['postalCode']=='46620' and org['telephone']=='+34961890616',file
    assert len([x for x in graph if x['@type']=='WebSite'])==1,file
    webpage=next(x for x in graph if x['@id']==url+'#webpage')
    assert webpage['url']==url and webpage['name']==title and webpage['inLanguage']==lang,file
    for e in doc.xpath('//*[@href or @src]'):
        v=e.get('src') or e.get('href');path=unquote(urlsplit(v).path)
        if not urlsplit(v).netloc and path.startswith('/') and not path.startswith('//'):
            target=root/path.lstrip('/')
            if path.endswith('/'):target=target/'index.html'
            assert target.exists(),(file,v)
    for a in doc.xpath('//*[@data-language-link]'):
        assert urljoin('/'+str(file.relative_to(root)),a.get('href')).removesuffix('index.html')==cfg['route'](page,a.get('data-language-link')).removesuffix('index.html')
assert sorted(etree.parse(str(root/'sitemap.xml')).xpath('//*[local-name()="loc"]/text()'))==sorted(urls)
for p in (root/'portal').glob('*.html'):
 assert 'noindex' in p.read_text(),p
print(f'PASS: {len(urls)} public language pages, headings, canonical/hreflang, structured data, local links, sitemap and private noindex.')

from PIL import Image
manifest=json.loads((root/'scripts/image-manifest.json').read_text()) if (root/'scripts/image-manifest.json').exists() else {}
for entry in manifest.values():
 for key in ('src','small'):
  if key in entry:
   with Image.open(root/entry[key].lstrip('/')) as im:im.load()
for p in [root/q for q in pages]+list((root/'en').rglob('*.html')):
 doc=html.parse(str(p))
 for img in doc.xpath('//img[@srcset]'):
  for candidate in img.get('srcset').split(','):
   assert (root/urljoin('/'+str(p.relative_to(root)),candidate.strip().split()[0]).lstrip('/')).exists()
assert html.parse(str(root/'index.html')).xpath('//meta[@name="google-site-verification"]')
home=html.parse(str(root/'index.html'))
assert home.xpath('string(//title)')=='BEBEPUNT COOP. V. - Ropa de bebé para tiendas y almacenes'
assert 'z_Y7TXx0eyC7eQEiXsnPd7C9jQsH6Eit5PE9rXYGEyo' in home.xpath('//meta[@name="google-site-verification"]/@content')
print('PASS: optimized images decode, responsive sources exist, verification tag present.')

# Public previews remain limited to three existing models; private commerce stays private.
for lang in ('es','en'):
 prefix='en/' if lang=='en' else ''
 for collection in ('ceremonia','verano-2027'):
  path=prefix+'colecciones/'+collection+'/index.html';doc=html.parse(str(root/path))
  assert len(doc.xpath('//section[@id="seleccion"]//img'))==3,path
  assert len(doc.xpath('//section[@id="seleccion"]//article/h3'))==3,path
  assert not doc.xpath('//input[@type="number"]|//button[contains(@id,"cart")]'),path
  graph=json.loads(doc.xpath('string(//script[@id="seo-schema"])'))['@graph']
  collection_page=next(x for x in graph if x['@type']=='CollectionPage')
  assert len(collection_page['mainEntity']['itemListElement'])==3,path
  assert not any(x.get('@type') in ('Offer','Product','AggregateRating') for x in graph),path
  assert len(next(x for x in graph if x['@type']=='BreadcrumbList')['itemListElement'])==3,path
  for item in collection_page['mainEntity']['itemListElement']:
   assert doc.xpath('//*[@id="'+urlsplit(item['url']).fragment+'"]'),path
  assert 'not currently available to order' in doc.xpath('string(//p[@class="seo-notice"])') if lang=='en' and collection=='verano-2027' else True
 # Every nested collection is reachable from both the hub and the retailer page.
 for source in ('colecciones/index.html','para-tiendas/index.html'):
  path=prefix+source;doc=html.parse(str(root/path))
  links={urlsplit(urljoin('/'+path,v)).path for v in doc.xpath('//a/@href')}
  for collection in ('ceremonia','verano-2027'):assert '/'+prefix+'colecciones/'+collection+'/index.html' in links,(path,collection)
 preload=html.parse(str(root/(prefix+'index.html'))).xpath('//link[@id="hero-preload"]/@href')[0]
 assert preload.endswith('fondo-ceremonia.webp')
print('PASS: three-model previews, translated collection links, breadcrumbs, no public offers and matching optimized hero preload.')
