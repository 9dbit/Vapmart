import {getHeroResult} from '@/lib/hero-banners';
import {getProductsResult,getBrandsResult} from '@/lib/api';
import {getWebsiteResult,getPublicCategories} from '@/lib/content-api';
import {HomeSections} from '@/components/home-sections';

export const dynamic='force-dynamic';

export default async function Home(){
  const [productResult,brandResult,heroResult,website,categoryResult]=await Promise.all([
    getProductsResult(),getBrandsResult(),getHeroResult(),getWebsiteResult(),
    getPublicCategories().then(items=>({items,error:null as string|null})).catch(()=>({items:[],error:'SOURCE_UNAVAILABLE'})),
  ]);
  return <main id="home"><h1 className="sr-only">Vapmart — produk pilihan per kategori</h1><HomeSections config={website.config} products={productResult.items} categories={categoryResult.items} brands={brandResult.items} heroResult={heroResult} productError={productResult.error} brandError={brandResult.error} categoryError={categoryResult.error}/></main>;
}
