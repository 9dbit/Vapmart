import Link from 'next/link';
import type {ActiveBrand} from '@/lib/api';
import type {HeroSlide} from '@/lib/hero-banners';
import type {Product} from '@/lib/types';
import type {PublicCategory,WebsiteConfig} from '@/lib/content-types';
import {homeCategoryTiles,homeProductGroups} from '@/lib/home-products';
import {DataStatus} from './data-status';
import {HeroCarousel} from './hero-carousel';
import {ParallaxAmbient} from './parallax-ambient';
import {ProductCard} from './product-grid';
import {BrandRail} from './brand-rail';
import {HomeMemberCard} from './home-member-card';
import {Icon} from './store-icon';
import '../app/restored-home.css';
import '../app/home-products.css';

export interface HomeSectionsProps {
  config:WebsiteConfig;
  products:Product[];
  categories:PublicCategory[];
  brands:ActiveBrand[];
  heroResult:{ok:boolean;items:HeroSlide[];error:string|null};
  productError?:string|null;
  brandError?:string|null;
  categoryError?:string|null;
  preview?:boolean;
}

export function HomeSections({config,products,categories,brands,heroResult,productError,brandError,categoryError,preview=false}:HomeSectionsProps){
  const groups=homeProductGroups(products,categories,config.categoryIds);
  const categoryTiles=homeCategoryTiles(categories);
  const id=(value:string)=>preview?'preview-'+value:value;
  const sections={
    hero:<>{heroResult.ok&&heroResult.items.length>0&&<div className="vm-hero-stage vm-trendora-hero">
      <ParallaxAmbient/><HeroCarousel slides={heroResult.items}/>
    </div>}{!heroResult.ok&&<DataStatus kind="banner" code={heroResult.error}/>}</>,
    categories:<section className="main-container vm-trendora-categories vm-live-categories" id={id('categories')} aria-labelledby={id('categories-title')}>
      <div className="vm-home-section-head"><h2 id={id('categories-title')}>{config.categoriesTitle}</h2><Link href="/catalog">Semua kategori <Icon name="next"/></Link></div>
      {categoryTiles.length>0?<div className="vm-trendora-category-grid">
        {categoryTiles.map(category=><Link href={'/catalog?category='+encodeURIComponent(category.slug)} key={category.id} className="vm-trendora-category" aria-label={'Lihat produk '+category.name} title={category.name}>
          <span className="vm-trendora-category-image">{category.image_url?<img src={category.image_url} width={112} height={112} alt="" loading="lazy"/>:<Icon name="categories"/>}</span>
          <span className="vm-trendora-category-title">{category.name}</span>
        </Link>)}
      </div>:<p className="vm-home-category-notice" role="status">{categoryError?'Kategori belum dapat dimuat.':'Kategori akan segera ditampilkan.'}</p>}
    </section>,
    products:<section className="main-container vm-home-products vm-collection" id={id('shop')} aria-labelledby={id('products-title')}>
      <div className="vm-home-section-head vm-home-products-head"><h2 id={id('products-title')}>{config.productsTitle}</h2><Link href="/catalog">Lihat semua <Icon name="next"/></Link></div>
      {productError?<DataStatus kind="produk" code={productError}/>:<>
        {categoryError&&<p className="vm-home-category-notice" role="status">Kategori belum dapat dimuat. Produk tetap dapat dilihat di bawah.</p>}
        {groups.length>0?groups.map(group=><section className="vm-home-product-group" key={group.key} aria-labelledby={id('category-'+group.key)} data-home-category={group.category?.slug||'all'}>
          <header className="vm-home-category-head"><h3 id={id('category-'+group.key)}>{group.title}</h3>
            <Link href={group.category?'/catalog?category='+encodeURIComponent(group.category.slug):'/catalog'} aria-label={'Lihat semua produk '+group.title}>Lihat semua <Icon name="next"/></Link>
          </header>
          <div className="product-grid vm-home-product-grid">{group.products.slice(0,config.productsPerCategory).map((product,index)=><ProductCard product={product} key={product.id} index={index}/>)}</div>
        </section>):<div className="vm-home-empty" role="status"><span className="vm-home-empty-icon"><Icon name="bag"/></span><h3>Koleksi segera hadir.</h3><p>{config.categoryIds.length?'Belum ada produk yang ditampilkan pada kategori ini.':'Vapmart sedang menyiapkan koleksi produk untuk Anda.'}</p><Link href="/catalog">Jelajahi katalog <Icon name="next"/></Link></div>}
      </>}
    </section>,
    membership:<section className="main-container vm-trendora-member" id={id('promo')} aria-labelledby={id('vm-club-title')}>
      <div className="vm-trendora-member-copy"><span className="vm-trendora-eyebrow">THE VAPMART CLUB</span><h2 id={id('vm-club-title')}>{config.membershipTitle}</h2><p>{config.membershipText}</p>
        <Link id={id('member')} href="/member-2" className="vm-trendora-member-link">{config.membershipButtonText} <span aria-hidden="true">→</span></Link>
      </div><HomeMemberCard/>
    </section>,
    brands:<section className="main-container vm-ref-brands vm-trendora-brands" id={id('brand')} aria-labelledby={id('brands-title')}>
      <div className="vm-home-section-head"><h2 id={id('brands-title')}>{config.brandTitle}</h2><Link href="/brand-partner">Lihat semua <Icon name="next"/></Link></div>
      {brandError?<DataStatus kind="brand" code={brandError}/>:brands.length>0?<BrandRail brands={brands}/>:<p className="vm-home-brand-empty">Brand partner akan ditampilkan di sini.</p>}
    </section>,
  };
  return <div className="legacy-home vm-reference-home vm-trendora-home vm-storefront-restored vm-product-home" data-vapmart-ui="products-by-category" inert={preview||undefined}>
    {config.sections.filter(section=>section.visible||section.id==='categories').map(section=><div className={'vm-home-section vm-home-section-'+section.id} data-home-section={section.id} key={section.id}>{sections[section.id]}</div>)}
  </div>;
}
