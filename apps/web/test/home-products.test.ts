import {test} from 'node:test';
import assert from 'node:assert/strict';
import {homeCategoryTiles,homeProductGroups} from '../src/lib/home-products';
import type {Product} from '../src/lib/types';
import type {PublicCategory} from '../src/lib/content-types';

const categories:PublicCategory[]=[
  {id:'home',slug:'home',name:'Home',parent_id:null,image_url:null,is_active:true},
  {id:'decor',slug:'decor',name:'Decor',parent_id:'home',image_url:null,is_active:true},
  {id:'accessories',slug:'accessories',name:'Accessories',parent_id:null,image_url:null,is_active:true},
  {id:'hidden',slug:'hidden',name:'Hidden',parent_id:null,image_url:null,is_active:false},
];
const product=(id:string,category:string,extra:Partial<Product>={}):Product=>({id,slug:id,name:id,description:'',category,is_active:true,price_idr:10000,stock_qty:1,image_url:null,...extra});

test('empty Accessories remains visible alongside the homepage defaults',()=>{
  const accessoriesOnly:PublicCategory[]=[{id:'accessories',name:'Accessories',slug:'accessories',parent_id:null,image_url:null,is_active:true,product_count:0}];
  const tiles=homeCategoryTiles(accessoriesOnly);
  assert.deepEqual(tiles.map(tile=>tile.name),['Brand','Pod','Mod','Cartridge','Liquid','Accessories']);
  assert.deepEqual(tiles.map(tile=>tile.key),['legacy-brand','legacy-pod','legacy-mod','legacy-cartridge','legacy-e-juice','accessories']);
  assert.deepEqual(tiles.map(tile=>tile.href),[
    '/brand-partner','/catalog?reference=pod#archive-gallery','/catalog?reference=mod#archive-gallery',
    '/catalog?reference=cartridge#archive-gallery','/catalog?reference=e-juice#archive-gallery','/catalog?category=accessories',
  ]);
  assert.ok(tiles.filter(tile=>tile.source==='legacy').every(tile=>Boolean(tile.image)));
  assert.equal(tiles.at(-1)?.source,'live');
});

test('default icons survive category-service outages and real categories replace or extend their matching shortcuts',()=>{
  assert.deepEqual(homeCategoryTiles([]).map(tile=>tile.name),['Brand','Pod','Mod','Cartridge','Liquid']);
  const live:PublicCategory[]=[
    {id:'accessories',name:'Accessories',slug:'accessories',parent_id:null,image_url:null,is_active:true,product_count:0},
    {id:'pod',name:'Pod Devices',slug:'pod',parent_id:null,image_url:'/api/media/pod',is_active:true,product_count:2},
    {id:'coils',name:'Coils',slug:'coils',parent_id:null,image_url:null,is_active:true,product_count:0},
    {id:'inactive',name:'Inactive',slug:'inactive',parent_id:null,image_url:null,is_active:false},
    {id:'child',name:'Pod Coils',slug:'pod-coils',parent_id:'pod',image_url:null,is_active:true},
  ];
  const tiles=homeCategoryTiles(live);
  assert.deepEqual(tiles.map(tile=>tile.name),['Brand','Pod Devices','Mod','Cartridge','Liquid','Coils','Accessories']);
  assert.equal(tiles[1].image,'/api/media/pod');
  assert.equal(tiles[1].href,'/catalog?category=pod');
  assert.equal(tiles[1].source,'live');
  assert.equal(tiles.some(tile=>tile.name==='Accessories'),true,'active Accessories is visible even without products');
  assert.equal(tiles.some(tile=>tile.name==='Inactive'||tile.name==='Pod Coils'),false);
});

test('home categories include descendant and multiple category memberships without duplicating a product within a section',()=>{
  const rows=[product('lamp','decor',{category_slugs:['decor','home']}),product('bag','accessories',{category_slugs:['accessories','home']})];
  const groups=homeProductGroups(rows,categories,[]);
  assert.deepEqual(groups.map(group=>[group.key,group.products.map(row=>row.id)]),[['home',['lamp','bag']],['accessories',['bag']]]);
});

test('configured category order selects only matching products and excludes drafts, variants and demo products',()=>{
  const rows=[product('lamp','decor'),product('bag','accessories'),product('draft','decor',{is_active:false}),product('demo-test','decor'),product('lamp-blue','decor',{product_type:'variation'}),product('child','decor',{parent_slug:'lamp'})];
  assert.deepEqual(homeProductGroups(rows,categories,['accessories','decor']).map(group=>[group.key,group.products.map(row=>row.id)]),[['accessories',['bag']],['decor',['lamp']]]);
});

test('an unavailable category service preserves the live product list without inventing category names',()=>{
  const groups=homeProductGroups([product('lamp','decor')],[],['home']);
  assert.equal(groups.length,1);assert.equal(groups[0].title,'Semua produk');assert.equal(groups[0].category,null);assert.equal(groups[0].products[0].id,'lamp');
});

test('unassigned products remain visible in automatic mode and inactive categories do not become public headings',()=>{
  const groups=homeProductGroups([product('lamp','decor'),product('unknown','legacy'),product('hidden-item','hidden')],categories,[]);
  assert.deepEqual(groups.map(group=>[group.key,group.products.map(row=>row.id)]),[['home',['lamp']],['all-products',['unknown','hidden-item']]]);
});

test('empty catalogs stay empty and entirely stale saved selections return to actual category groups',()=>{
  assert.deepEqual(homeProductGroups([],categories,[]),[]);
  assert.deepEqual(homeProductGroups([product('lamp','decor')],categories,['missing']).map(group=>[group.key,group.products.map(row=>row.id)]),[['home',['lamp']]]);
});

test('a mix of live and stale saved selections preserves only the live selection',()=>{
  const groups=homeProductGroups([product('lamp','decor'),product('bag','accessories')],categories,['missing','accessories']);
  assert.deepEqual(groups.map(group=>[group.key,group.products.map(row=>row.id)]),[['accessories',['bag']]]);
});
