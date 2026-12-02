import {ContentAdminShell} from '@/components/content-admin-shell';
import {WebsiteEditor} from '@/components/website-editor';
import {getProductsResult,getBrandsResult} from '@/lib/api';
import {getHeroResult} from '@/lib/hero-banners';
import {getPublicCategories} from '@/lib/content-api';
import {settleCollection} from '@/lib/collection-read';
export const dynamic='force-dynamic';
export default async function Page(){
  const [products,brands,heroResult,categories]=await Promise.all([getProductsResult(),getBrandsResult(),getHeroResult(),settleCollection(getPublicCategories)]);
  return <ContentAdminShell section="website"><WebsiteEditor previewData={{products:products.items,brands:brands.items,categories:categories.items,heroResult,productError:products.error,brandError:brands.error,categoryError:categories.error}}/></ContentAdminShell>;
}
