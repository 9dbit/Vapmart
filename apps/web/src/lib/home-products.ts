import type {Product} from './types';
import type {PublicCategory} from './content-types';
import {homepageCategoryTiles as defaultCategoryTiles} from './merchandising';

export type HomeProductGroup={key:string;title:string;category:PublicCategory|null;products:Product[]};
export type HomeCategoryTile={key:string;name:string;image:string|null;href:string;source:'legacy'|'live'};

const defaultCategorySlugs=new Set(['brand','pod','mod','cartridge','e-juice','liquid']);

/**
 * The five original visual category shortcuts are part of the storefront's
 * default navigation, not inventory data. Keep them present when the only
 * database category is the protected, empty Accessories fallback.
 *
 * If a matching live category exists, use its real URL and uploaded image;
 * otherwise preserve the previous read-only archive destination and artwork.
 * Additional active top-level categories are appended after the defaults.
 */
export function homeCategoryTiles(categories:PublicCategory[]):HomeCategoryTile[]{
  const active=categories.filter(category=>category.is_active!==false&&!category.parent_id);
  const bySlug=new Map(active.map(category=>[category.slug,category]));
  const used=new Set<string>();
  const defaults:HomeCategoryTile[]=defaultCategoryTiles.map(item=>{
    const aliases=item.legacy_key==='e-juice'?['e-juice','liquid']:item.legacy_key==='brand'?[]:[item.legacy_key];
    const category=aliases.map(slug=>bySlug.get(slug)).find((value):value is PublicCategory=>Boolean(value));
    if(category){
      used.add(category.id);
      return {key:category.id,name:category.name,image:category.image_url||item.image,
        href:'/catalog?category='+encodeURIComponent(category.slug),source:'live'};
    }
    const href=item.legacy_key==='brand'?item.href:
      '/catalog?reference='+encodeURIComponent(item.legacy_key)+'#archive-gallery';
    return {key:'legacy-'+item.legacy_key,name:item.name,image:item.image,href,source:'legacy'};
  });
  const extras:HomeCategoryTile[]=active
    .filter(category=>!used.has(category.id)&&!defaultCategorySlugs.has(category.slug)&&category.slug!=='accessories')
    .map(category=>({key:category.id,name:category.name,image:category.image_url,
      href:'/catalog?category='+encodeURIComponent(category.slug),source:'live'}));
  const accessories=active.find(category=>category.slug==='accessories');
  if(accessories&&Number(accessories.product_count??0)>0){
    extras.push({key:accessories.id,name:accessories.name,image:accessories.image_url,
      href:'/catalog?category='+encodeURIComponent(accessories.slug),source:'live'});
  }
  return [...defaults,...extras];
}

/** A parent category includes its descendants, matching the catalog filter. */
export function homeProductGroups(products:Product[],categories:PublicCategory[],categoryIds:string[]):HomeProductGroup[]{
  const active=products.filter(product=>product.is_active&&product.product_type!=='variation'&&!product.parent_slug&&!product.slug.startsWith('demo-'));
  const liveCategories=categories.filter(category=>category.is_active!==false);
  const byId=new Map(liveCategories.map(category=>[category.id,category]));
  const selected=categoryIds.flatMap(id=>byId.has(id)?[byId.get(id)!]:[]);
  // A category may be removed after these settings were saved. If every saved
  // selection is stale, keep the homepage useful by returning to automatic mode.
  const automatic=!selected.length;
  const chosen=automatic
    ?liveCategories.filter(category=>!category.parent_id||!byId.has(category.parent_id))
    :selected;
  const assigned=new Set<string>();
  const groups:HomeProductGroup[]=chosen.map(category=>{
    const descendants=new Set([category.id]);
    let changed=true;
    while(changed){
      changed=false;
      for(const candidate of liveCategories){
        if(candidate.parent_id&&descendants.has(candidate.parent_id)&&!descendants.has(candidate.id)){
          descendants.add(candidate.id);changed=true;
        }
      }
    }
    const slugs=new Set(liveCategories.filter(item=>descendants.has(item.id)).map(item=>item.slug));
    const matches=active.filter(product=>[product.category,...product.category_slugs||[]].some(slug=>slugs.has(slug)));
    matches.forEach(product=>assigned.add(product.id));
    return {key:category.id,title:category.name,category,products:matches};
  }).filter(group=>group.products.length>0);
  // Products remain discoverable if their legacy category is no longer in the
  // public tree, or if the category service is temporarily unavailable.
  if(automatic){
    const remaining=active.filter(product=>!assigned.has(product.id));
    if(remaining.length)groups.push({key:'all-products',title:groups.length?'Produk lainnya':'Semua produk',category:null,products:remaining});
  }
  return groups;
}
