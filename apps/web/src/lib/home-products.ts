import type {Product} from './types';
import type {PublicCategory} from './content-types';

export type HomeProductGroup={key:string;title:string;category:PublicCategory|null;products:Product[]};

/** Keep top-level category navigation visible even when a category has no products yet. */
export function homeCategoryTiles(categories:PublicCategory[]):PublicCategory[]{
  return categories.filter(category=>category.is_active!==false&&!category.parent_id);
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
