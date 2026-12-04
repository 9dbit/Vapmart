export const homeSectionIds=['hero','categories','products','membership','brands'] as const;
export type HomeSectionId=typeof homeSectionIds[number];
export type SocialPlatform='facebook'|'instagram'|'youtube'|'tiktok';
export interface WebsiteConfig {
  sections:{id:HomeSectionId;visible:boolean}[];
  categoriesTitle:string;
  productsTitle:string;
  categoryIds:string[];
  productsPerCategory:number;
  membershipTitle:string;
  membershipText:string;
  membershipButtonText:string;
  brandTitle:string;
  footerText:string;
  socials:Record<SocialPlatform,string>;
}
export const defaultWebsiteConfig:WebsiteConfig={
  sections:homeSectionIds.map(id=>({id,visible:true})),
  categoriesTitle:'Belanja berdasarkan kategori',
  productsTitle:'Produk Pilihan',
  categoryIds:[],
  productsPerCategory:8,
  membershipTitle:'Belanja lebih seru jadi member.',
  membershipText:'Akun, Coin, dan benefit dalam satu tempat.',
  membershipButtonText:'Lihat benefit',
  brandTitle:'Brand Partner',
  footerText:'Jelajahi brand dan koleksi pilihan di Vapmart.',
  socials:{facebook:'',instagram:'',youtube:'',tiktok:''},
};
export interface WebsiteEnvelope {config:WebsiteConfig;version:number;updatedAt:string;}
export interface PublicCategory {id:string;name:string;slug:string;parent_id:string|null;image_url:string|null;description?:string;is_active:boolean;sort_order?:number;product_count?:number;}
export type ArticleBlock={id:string;type:'paragraph'|'heading'|'list'|'quote';text:string};
export type ArticleStatus='draft'|'published'|'archived';
export interface ArticleSeo {title:string;description:string;noindex:boolean;}
export const emptyArticleSeo:ArticleSeo={title:'',description:'',noindex:false};
export interface Article {
  id:string;title:string;slug:string;excerpt:string;coverUrl:string;coverAlt:string;
  blocks:ArticleBlock[];status:ArticleStatus;version:number;seo?:ArticleSeo;relatedLimit?:number;editorialEducation?:boolean;
  publishedAt:string|null;createdAt:string;updatedAt:string;
}
export interface ArticleList {items:Article[];total:number;page:number;pageSize:number;hasMore:boolean;}
