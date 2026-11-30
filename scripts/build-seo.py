"""Regenerate public metadata and static English pages. Requires lxml and Pillow.
Run from any directory: python scripts/build-seo.py
Set SITE_ORIGIN when permanently migrating the production domain.
"""
from pathlib import Path
from lxml import html, etree
from PIL import Image
from urllib.parse import urljoin, urlsplit
import os, json, re, copy, posixpath
ROOT=Path(__file__).resolve().parents[1]
ORIGIN=os.environ.get('SITE_ORIGIN','https://bebepunt.com').rstrip('/')
SITE_NAME='BEBEPUNT COOP. V.'
PAGES={
'index.html': ('BEBEPUNT COOP. V. - Ropa de bebé para tiendas y almacenes','BEBEPUNT COOP. V. - Baby clothing for retailers and wholesalers','BEBEPUNT COOP. V.: diseño y fabricación de ropa de bebé en Ayora, Valencia. Colecciones de punto y ceremonia al por mayor para tiendas y almacenes.','BEBEPUNT COOP. V.: baby clothing designed and made in Ayora, Valencia, Spain. Wholesale knitwear and occasion wear for retailers and wholesalers.','BEBEPUNT COOP. V. - Ropa de bebé para tiendas y almacenes','BEBEPUNT COOP. V. - Baby clothing for retailers and wholesalers'),
'about/index.html':('Fabricante de ropa de bebé en España | BEBEPUNT','Baby clothing manufacturer in Spain | BEBEPUNT','BEBEPUNT, fabricante de ropa de bebé en Ayora, Valencia. Diseño, punto y confección propios en España para tiendas de moda infantil y almacenes.','BEBEPUNT manufactures baby clothing in Ayora, Valencia, Spain. Our own design, knitwear production and garment making for retailers and wholesalers.','BEBEPUNT: Nuestra historia y fabricación en Ayora','BEBEPUNT: Our history and manufacturing in Ayora'),
'colecciones/index.html':('Colecciones de ropa de bebé y ceremonia | BEBEPUNT','Baby clothing and occasion wear collections | BEBEPUNT','Descubre Ceremonia y Verano 27 de BEBEPUNT, ropa de bebé fabricada en Ayora. Otoño-Invierno: próximamente, enero de 2027. Catálogo para profesionales.','Explore BEBEPUNT occasion wear and Summer 27, baby clothing made in Ayora. Autumn-Winter: coming January 2027. Catalogue for retailers and wholesalers.','Colecciones de ropa de bebé y ceremonia','Baby clothing and occasion wear collections'),
'colecciones/ceremonia/index.html':('Ropa de ceremonia para bebé al por mayor | BEBEPUNT','Wholesale baby occasion wear | BEBEPUNT','Colección de ceremonia BEBEPUNT: vestidos, jesusitos y conjuntos de bebé fabricados en España. Información y catálogo profesional para tiendas y almacenes.','BEBEPUNT occasion wear: baby dresses, dress sets and outfits made in Spain. Explore the collection and request trade information and catalogue access.','Ropa de ceremonia para bebé al por mayor','Wholesale baby occasion wear'),
'colecciones/verano-2027/index.html':('Ropa de bebé Verano 27 para tiendas | BEBEPUNT','Summer 27 baby clothing for retailers | BEBEPUNT','Descubre Verano 27 de BEBEPUNT: peleles, vestidos y petos para bebé. Selección pública y catálogo para profesionales. Actualmente no disponible para pedidos.','Discover BEBEPUNT Summer 27: baby rompers, dresses and dungarees. Public preview and trade catalogue. This collection is not currently available to order.','Ropa de bebé Verano 27 para tiendas','Summer 27 baby clothing for retailers'),
'para-tiendas/index.html':('Ropa de bebé al por mayor para tiendas y almacenes | BEBEPUNT','Wholesale baby clothing for retailers and wholesalers | BEBEPUNT','¿Tienes una tienda de moda infantil? Conoce BEBEPUNT, fabricante de ropa de bebé en España, y solicita información para distribuir nuestras colecciones.','Do you run a baby clothing shop? Discover BEBEPUNT, a baby clothing manufacturer in Spain, and enquire about stocking our collections.','Ropa de bebé al por mayor para tiendas y almacenes','Wholesale baby clothing for retailers and wholesalers'),
'puntos-de-venta/index.html':('Sede y puntos de venta de BEBEPUNT en Ayora','BEBEPUNT headquarters in Ayora and stockists','Localiza la sede de BEBEPUNT COOP. V. en el Polígono Industrial San Antón de Ayora, Valencia. Abre el mapa para consultar cómo llegar.','Locate BEBEPUNT COOP. V. at San Antón Industrial Estate in Ayora, Valencia, Spain. Open the map to get directions to our headquarters.','Tiendas y puntos de venta BEBEPUNT','BEBEPUNT shops and stockists'),
'contacto/index.html':('Contacto BEBEPUNT en Ayora | Tiendas y distribuidores','Contact BEBEPUNT in Ayora | Retailers and distributors','Contacta con BEBEPUNT COOP. V. en Ayora, Valencia: 961 890 616. Información sobre ropa de bebé, colecciones y distribución para tiendas y almacenes.','Contact BEBEPUNT COOP. V. in Ayora, Valencia, Spain: +34 961 890 616. Enquire about baby clothing, collections and wholesale distribution.','Contacta con BEBEPUNT','Contact BEBEPUNT')}
def route(path,lang):
    return ('/en/' if lang=='en' else '/')+('' if path=='index.html' else path)
def bilingual(tag,es,en,**attrs):
    e=html.Element(tag,**attrs);e.set('data-es',es);e.set('data-en',en);e.text=es;return e
def replace_content(el,value):
    for c in list(el):el.remove(c)
    el.text=None
    fragments=html.fragments_fromstring(value)
    for f in fragments:
        if isinstance(f,str): el.text=(el.text or '')+f
        else:el.append(f)
def paths(doc,path,lang):
    def rewrite(v):
        if not v or v.startswith(('#','data:','mailto:','tel:','javascript:','//')) or urlsplit(v).scheme:return v
        absolute=urlsplit(urljoin('/'+path,v)); p=absolute.path
        key=p.lstrip('/')
        if key=='' :key='index.html'
        if key in PAGES:p=route(key,lang)
        return p+('?' +absolute.query if absolute.query else '')+('#'+absolute.fragment if absolute.fragment else '')
    for el in doc.iter():
        for attr in ('href','src','action','poster'):
            if el.get(attr):el.set(attr,rewrite(el.get(attr)))
        if el.get('style'):el.set('style',re.sub(r'url\([\'"]?([^\)\'\"]+)[\'"]?\)',lambda m:'url('+rewrite(m[1])+')',el.get('style')))
        if el.tag=='style' and el.text:el.text=re.sub(r'url\([\'"]?([^\)\'\"]+)[\'"]?\)',lambda m:'url('+rewrite(m[1])+')',el.text)
    # Public menu headings must be crawlable, not placeholder links.
    for a in doc.xpath('//a[@href="#"][.//span[@data-es="COLECCIONES"]]'):a.set('href',route('colecciones/index.html',lang))
    for a in doc.xpath('//a[@data-privacy]'):a.set('href','/politica-privacidad-bebepunt/privacidad/index.html')

def optimize_assets(doc,path):
    manifest_file=ROOT/'scripts/image-manifest.json'
    if not manifest_file.exists():return
    manifest=json.loads(manifest_file.read_text())
    by_output={v['src']:v for v in manifest.values()}
    for img in doc.xpath('//img[@src]'):
        src=urlsplit(urljoin('/'+path,img.get('src'))).path
        entry=manifest.get(src) or by_output.get(src)
        if entry:
            img.set('src',entry['src']);img.set('width',str(entry['width']));img.set('height',str(entry['height']))
            if 'small' in entry:
                img.set('srcset',f"{entry['small']} {entry['small_width']}w, {entry['src']} {entry['width']}w")
                img.set('sizes','(max-width: 700px) calc(100vw - 48px), 360px' if img.xpath('ancestor::div[contains(@class,"cuadricula")]') else '(max-width: 700px) 100vw, 50vw')
        if not img.xpath('ancestor::header') and not img.xpath('ancestor::section[contains(@class,"cabecera-int")]'):
            img.set('loading','lazy')
    for el in doc.xpath('//*[@style]|//style'):
        value=el.get('style') if el.tag!='style' else el.text
        if not value:continue
        for source,entry in manifest.items():
            value=value.replace(source,entry['src'])
        if el.tag=='style':el.text=value
        else:el.set('style',value)
    head=doc.find('head')
    if path=='index.html':
        for el in head.xpath('./link[@id="hero-preload"]'):head.remove(el)
        hero=manifest.get('/img/fondo-ceremonia.jpg',{}).get('src','/img/fondo-ceremonia.jpg')
        etree.SubElement(head,'link',id='hero-preload',rel='preload',href=hero,**{'as':'image','type':'image/webp' if hero.endswith('.webp') else 'image/jpeg','fetchpriority':'high'})

def portable_paths(doc, output_path):
    """Keep resources and navigation within the site when hosted in a subdirectory."""
    directory=posixpath.dirname(output_path) or '.'
    def relative(value):
        if not value.startswith('/') or value.startswith('//'):return value
        parts=urlsplit(value)
        target=parts.path.lstrip('/')
        if not target or target.endswith('/'):target+='index.html'
        return posixpath.relpath(target,directory)+('?' +parts.query if parts.query else '')+('#'+parts.fragment if parts.fragment else '')
    for el in doc.iter():
        for attr in ('href','src','action','poster'):
            if el.get(attr):el.set(attr,relative(el.get(attr)))
        if el.get('srcset'):
            el.set('srcset',', '.join(relative(c.strip().split()[0])+' '+c.strip().split()[1] for c in el.get('srcset').split(',')))
        if el.get('style'):el.set('style',re.sub(r'url\(([^)]+)\)',lambda m:'url('+relative(m[1])+')',el.get('style')))
        if el.tag=='style' and el.text:el.text=re.sub(r'url\(([^)]+)\)',lambda m:'url('+relative(m[1])+')',el.text)

def build():
 for path,data in PAGES.items():
    base=html.document_fromstring((ROOT/path).read_text())
    # Keep one visible main heading, with lower levels used for subsections.
    hs=base.xpath('//h1')
    if not hs:
        h=bilingual('h1',data[4],data[5],**{'class':'seo-title'})
        target=base.get_element_by_id('intro') if path=='index.html' else base.xpath('//section[contains(@class,"cabecera-int")]')[0]
        target.insert(0,h)
    else:
        h=hs[0];replace_content(h,data[4]);h.set('data-es',data[4]);h.set('data-en',data[5])
    if path=='about/index.html':
        for lang,subtitle in [('es','Nuestra historia y fabricación en Ayora'),('en','Our history and manufacturing in Ayora')]:
            h.set('data-'+lang,'<span class="company-title-brand">BEBEPUNT</span><span class="company-title-subtitle">'+subtitle+'</span>')
        replace_content(h,h.get('data-es'))
    for e in base.xpath('//h2[not(normalize-space())]'):e.getparent().remove(e)
    if path=='index.html':
        for e in base.xpath('//div[contains(@class,"slide")]/h3'):e.tag='p';e.set('class','collection-label')
        for e in base.xpath('//a[@class="banner"]/h4'):e.tag='p'
        for e in base.xpath('//div[contains(concat(" ",@class," ")," opi ")]/h4'):e.tag='h3'
    if path=='index.html' and not base.xpath('//*[@id="seo-retail-intro"]'):
        section=base.get_element_by_id('intro')
        section.append(bilingual('p','Diseñamos y fabricamos ropa de bebé en Ayora, Valencia. Descubre nuestras colecciones de punto y ceremonia para tiendas de moda infantil.','We design and manufacture baby clothing in Ayora, Valencia, Spain. Explore our knitwear and occasion wear collections for baby clothing retailers.',id='seo-retail-intro'))
        section.append(bilingual('a','Información para tiendas y distribuidores','Information for retailers and distributors',href='/para-tiendas/index.html',**{'class':'btn oscuro'}))
    if path=='colecciones/index.html' and not base.xpath('//*[@id="seo-collections-intro"]'):
        h=base.xpath('//h1')[0]
        p=bilingual('p','Conoce nuestras propuestas de ropa de bebé para cada temporada y la colección de ceremonia. La colección de ceremonia está disponible actualmente para tiendas; el resto de colecciones no está disponible para pedidos.','Explore our seasonal baby clothing and occasion wear collections. The occasion wear collection is currently available to retailers; the other collections are not currently available to order.',id='seo-collections-intro',**{'class':'seo-intro'})
        h.addnext(p)
    # Below-fold images: reserve aspect ratio and defer network work.
    for img in base.xpath('//img[@src]'):
        file=ROOT/urlsplit(urljoin('/'+path,img.get('src'))).path.lstrip('/')
        if file.is_file():
            try:
                with Image.open(file) as im:img.set('width',str(im.width));img.set('height',str(im.height))
            except OSError:pass
        img.set('decoding','async')
        if not img.xpath('ancestor::header') and path=='index.html':img.set('loading','lazy')
        if 'alt' not in img.attrib:img.set('alt','')
    for lang in ('es','en'):
        doc=copy.deepcopy(base);doc.set('lang',lang);doc.set('data-page-lang',lang)
        for e in doc.xpath('//*[@data-es and @data-en]'):replace_content(e,e.get('data-'+lang))
        for attr in ('alt','title','placeholder','aria-label'):
            for e in doc.xpath('//*[@data-'+attr+'-'+lang+']'):e.set(attr,e.get('data-'+attr+'-'+lang))
        paths(doc,path,lang)
        optimize_assets(doc,path)
        head=doc.find('head');canonical=ORIGIN+route(path,lang); title=data[0 if lang=='es' else 1];desc=data[2 if lang=='es' else 3]
        # Stable square icons are shared by both languages and remain crawlable.
        for e in head.xpath('./link[@rel="icon" or @rel="shortcut icon" or @rel="apple-touch-icon"]'):head.remove(e)
        etree.SubElement(head,'link',rel='icon',href='/favicon.ico',sizes='16x16 32x32 48x48',type='image/x-icon')
        etree.SubElement(head,'link',rel='icon',href='/img/favicon-bebepunt.png',sizes='192x192',type='image/png')
        etree.SubElement(head,'link',rel='apple-touch-icon',href='/img/apple-touch-icon.png',sizes='180x180')
        for e in head.xpath('./title|./meta[@name="description" or starts-with(@property,"og:") or starts-with(@name,"twitter:")]|./link[@rel="canonical" or @hreflang]|./script[@id="seo-schema"]|./noscript[@id="seo-noscript"]'):head.remove(e)
        etree.SubElement(head,'title').text=title
        def meta(**a):etree.SubElement(head,'meta',**a)
        meta(name='description',content=desc)
        etree.SubElement(head,'link',rel='canonical',href=canonical)
        for l in ('es','en','x-default'):etree.SubElement(head,'link',rel='alternate',hreflang=l,href=ORIGIN+route(path,'es' if l=='x-default' else l))
        for prop,val in {'type':'website','site_name':SITE_NAME,'title':title,'description':desc,'url':canonical,'image':ORIGIN+'/img/logo-bebepunt-largo.png','locale':'es_ES' if lang=='es' else 'en_GB'}.items():meta(property='og:'+prop,content=val)
        meta(name='twitter:card',content='summary');meta(name='twitter:title',content=title);meta(name='twitter:description',content=desc);meta(name='twitter:image',content=ORIGIN+'/img/logo-bebepunt-largo.png')
        org={'@type':'Organization','@id':ORIGIN+'/#organization','name':SITE_NAME,'legalName':SITE_NAME,'alternateName':'BEBEPUNT','url':ORIGIN+'/','logo':ORIGIN+'/img/logo-bebepunt-largo.png','telephone':'+34961890616','email':'contabilidadbebepunt@gmail.com','address':{'@type':'PostalAddress','streetAddress':'Polígono Industrial San Antón, parcela 31, 3','addressLocality':'Ayora','addressRegion':'Valencia','postalCode':'46620','addressCountry':'ES'},'sameAs':['https://www.instagram.com/bebepunt/','https://www.facebook.com/bebepunt']}
        website={'@type':'WebSite','@id':ORIGIN+'/#website','url':ORIGIN+'/','name':SITE_NAME,'alternateName':'BEBEPUNT','inLanguage':['es','en'],'publisher':{'@id':org['@id']}}
        page_type={'colecciones/ceremonia/index.html':'CollectionPage','colecciones/verano-2027/index.html':'CollectionPage','about/index.html':'AboutPage','contacto/index.html':'ContactPage','colecciones/index.html':'CollectionPage'}.get(path,'WebPage')
        webpage={'@type':page_type,'@id':canonical+'#webpage','url':canonical,'name':title,'description':desc,'inLanguage':lang,'isPartOf':{'@id':website['@id']},'about':{'@id':org['@id']}}
        graph=[org,website,webpage]
        if path!='index.html':
            crumbs=[{'@type':'ListItem','position':1,'name':'Inicio' if lang=='es' else 'Home','item':ORIGIN+route('index.html',lang)}]
            if path.startswith('colecciones/') and path!='colecciones/index.html':crumbs.append({'@type':'ListItem','position':2,'name':'Colecciones' if lang=='es' else 'Collections','item':ORIGIN+route('colecciones/index.html',lang)})
            crumbs.append({'@type':'ListItem','position':len(crumbs)+1,'name':data[4 if lang=='es' else 5],'item':canonical})
            graph.append({'@type':'BreadcrumbList','itemListElement':crumbs})
        if path.startswith('colecciones/'):
            items=[]
            if path=='colecciones/index.html':
                for child in ['colecciones/ceremonia/index.html','colecciones/verano-2027/index.html']:
                    items.append({'@type':'ListItem','position':len(items)+1,'name':PAGES[child][4 if lang=='es' else 5],'url':ORIGIN+route(child,lang)})
            else:
                for article in doc.xpath('//section[@id="seleccion"]//article[@id]'):
                    items.append({'@type':'ListItem','position':len(items)+1,'name':article.xpath('string(./h3)'),'url':canonical+'#'+article.get('id')})
            webpage['mainEntity']={'@type':'ItemList','itemListElement':items}
        for domain in ['https://fonts.googleapis.com','https://fonts.gstatic.com']:
            if not head.xpath('./link[@rel="preconnect" and @href="'+domain+'"]'):
                connection=etree.SubElement(head,'link',rel='preconnect',href=domain)
                if 'gstatic' in domain:connection.set('crossorigin','anonymous')
        etree.SubElement(head,'script',type='application/ld+json',id='seo-schema').text=json.dumps({'@context':'https://schema.org','@graph':graph},ensure_ascii=False)
        etree.SubElement(etree.SubElement(head,'noscript',id='seo-noscript'),'style').text='.reveal{opacity:1!important;transform:none!important}'
        for holder in doc.xpath('//*[contains(concat(" ",@class," ")," idioma ")]'):
            for c in list(holder):holder.remove(c)
            holder.text=None
            for l in ('es','en'):
                a=etree.SubElement(holder,'a',href=route(path,l),hreflang=l,lang=l);a.text=l.upper();a.set('data-language-link',l)
                if l==lang:a.set('aria-current','page')
                a.tail=' / ' if l=='es' else ''
        portable_paths(doc,('en/' if lang=='en' else '')+path)
        dest=ROOT/(('en/' if lang=='en' else '')+path);dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_text('<!DOCTYPE html>\n'+html.tostring(doc,encoding='unicode',method='html')+'\n')
 sitemap=etree.Element('urlset',xmlns='http://www.sitemaps.org/schemas/sitemap/0.9')
 for p in PAGES:
    for l in ('es','en'):etree.SubElement(etree.SubElement(sitemap,'url'),'loc').text=ORIGIN+route(p,l)
 (ROOT/'sitemap.xml').write_bytes(etree.tostring(sitemap,encoding='UTF-8',xml_declaration=True,pretty_print=True))
 (ROOT/'robots.txt').write_text('User-agent: *\nAllow: /\n\nSitemap: '+ORIGIN+'/sitemap.xml\n')
if __name__=='__main__':build()
