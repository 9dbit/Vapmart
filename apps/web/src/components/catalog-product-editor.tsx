'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {CatalogContentReview} from './catalog-content-review';
import {CatalogNotice,useCatalogAdmin} from './catalog-admin-shell';
import {publicationHints,type PublicationHint} from '@/lib/catalog-publish-hints';
import {ImagesField,PriceFields,StockFields,stockDrafts,stockPayload,inputDate,pricesPayload,type Lookup,type StockDraft} from './catalog-editor-fields';
const blank={name:'',slug:'',sku:'',description:'',product_type:'simple',price_idr:'',sale_price_idr:'',sale_starts_at:'',sale_ends_at:'',brand_id:'',fulfillment_owner_brand_id:'',weight_grams:'',length_cm:'',width_cm:'',height_cm:''};
const slugify=(v:string)=>v.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s-]/g,'').trim().replace(/[\s-]+/g,'-').slice(0,120);
function draft(p:any){return {...blank,...p,price_idr:String(p.price_idr??''),sale_price_idr:p.sale_price_idr==null?'':String(p.sale_price_idr),sale_starts_at:inputDate(p.sale_starts_at),sale_ends_at:inputDate(p.sale_ends_at),brand_id:p.brand_id||'',fulfillment_owner_brand_id:p.fulfillment_owner_brand_id||'',...Object.fromEntries(['weight_grams','length_cm','width_cm','height_cm'].map(k=>[k,p[k]??'']))};}
const dimensionPayload=(p:any)=>Object.fromEntries(['weight_grams','length_cm','width_cm','height_cm'].map(k=>[k,p[k]===''||p[k]==null?null:Number(p[k])]));
export function CatalogProductEditor({id,archivePublish=false}:{id?:string;archivePublish?:boolean}){
 const {request}=useCatalogAdmin(),router=useRouter();const [lookups,setLookups]=useState<Lookup|null>(null),[p,setP]=useState<any>({...blank}),[version,setVersion]=useState<number|undefined>(),[images,setImages]=useState<string[]>([]),[cats,setCats]=useState<string[]>([]),[attrs,setAttrs]=useState<{name:string;values:string}[]>([]),[variants,setVariants]=useState<any[]>([]),[stocks,setStocks]=useState<StockDraft[]>([]),[active,setActive]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[publishProblems,setPublishProblems]=useState<PublicationHint[]>([]),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
 const requestKey=useRef<{hash:string;key:string}|null>(null),dirty=useRef(false),slugEdited=useRef(!!id);
 function hydrate(d:any,l:Lookup){setP(draft(d.product));setVersion(d.product.edit_version);setImages([d.product.image_url,...d.product.gallery_urls||[]].filter(Boolean));setCats(d.product.category_ids||[]);setAttrs((d.product.attributes||[]).map((a:any)=>({name:a.name,values:a.values.join(', ')})));setVariants(d.variants.map((v:any)=>({...draft(v),expectedVersion:v.edit_version,enabled:v.is_active,warehouseStocks:stockDrafts(l,d.stock,v.id),images:[v.image_url,...v.gallery_urls||[]].filter(Boolean)})));setStocks(stockDrafts(l,d.stock,d.product.id));setActive(d.product.is_active);dirty.current=false;}
 useEffect(()=>{let live=true;setLoading(true);setError('');(async()=>{try{const l=await request<Lookup>('lookups');const d=id?await request('products/'+id):null;if(!live)return;setLookups(l);if(d)hydrate(d,l);else{setStocks(stockDrafts(l,[]));setCats(l.categories.filter(c=>c.slug==='accessories'&&c.is_active).map(c=>c.id));}}catch(e){if(live)setError((e as Error).message);}finally{if(live)setLoading(false);}})();return()=>{live=false};},[id,revision]);
 useEffect(()=>{const fn=(e:BeforeUnloadEvent)=>{if(dirty.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',fn);return()=>window.removeEventListener('beforeunload',fn);},[]);
 function field(k:string,v:string){dirty.current=true;if(k==='slug')slugEdited.current=true;setP((x:any)=>({...x,[k]:v,...(k==='name'&&!id&&!slugEdited.current?{slug:slugify(v)}:{})}));}
 function changeProductType(next:string){
  if(next===p.product_type)return;
  if(id&&active){setError('Nonaktifkan produk terlebih dahulu sebelum mengubah jenis produk.');return;}
  if(id&&next==='simple'&&variants.some(v=>v.id)){setError('Produk sudah memiliki SKU varian tersimpan. Gunakan produk simple baru agar SKU, stok, dan riwayat varian tetap utuh.');return;}
  field('product_type',next);setError('');setPublishProblems([]);
  setNotice(next==='simple'&&variants.length?'Pilihan variasi tetap tersimpan di form selama belum menyimpan sebagai Simple.':'Jenis produk berubah di form. Periksa data lalu simpan perubahan.');
 }
 const definitions=()=>attrs.map(a=>({name:a.name.trim(),values:a.values.split(',').map(x=>x.trim()).filter(Boolean)}));
 function generate(){if(!lookups)return;try{const defs=definitions();if(!defs.length||defs.some(a=>!a.name||!a.values.length)||new Set(defs.map(a=>a.name.toLowerCase())).size!==defs.length)throw Error('Isi 1-3 atribut berbeda dan pilihan dipisahkan koma');let combinations:any[]=[{}];for(const d of defs){combinations=combinations.flatMap(c=>d.values.map(v=>({...c,[d.name]:v})));if(combinations.length>200)throw Error('Maksimal 200 kombinasi. Kurangi pilihan atribut.');}
 const key=(o:any)=>JSON.stringify(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)));const next=combinations.map((opt,i)=>variants.find(v=>key(v.option_values)===key(opt))||{...blank,...p,id:undefined,expectedVersion:undefined,sku:p.sku?p.sku+'-'+String(i+1).padStart(2,'0'):'',option_values:opt,enabled:true,warehouseStocks:stockDrafts(lookups,[]),images:[]});
 if(variants.some(v=>v.id&&!next.some(n=>n.id===v.id)))throw Error('Atribut baru menghapus kombinasi existing. Pertahankan pilihan existing dan nonaktifkan SKU yang tidak dijual.');setVariants(next);dirty.current=true;setError('');}catch(e){setError((e as Error).message);}}
 function updateVariant(i:number,k:string,v:any){dirty.current=true;setVariants(prev=>prev.map((x,n)=>i===n?{...x,[k]:v}:x));}
 async function save(e:FormEvent){e.preventDefault();if(!lookups)return;setBusy(true);setError('');setNotice('');try{
 const product={name:p.name,slug:p.slug,sku:p.sku||null,description:p.description,product_type:p.product_type,brand_id:p.brand_id||null,fulfillment_owner_brand_id:p.fulfillment_owner_brand_id||null,categoryIds:cats,attributes:p.product_type==='variable'?definitions():[],image_url:images[0]||null,gallery_urls:images.slice(1),...pricesPayload(p.product_type==='variable'?{...p,price_idr:p.price_idr||'0'}:p),...dimensionPayload(p)};
 const payload={...(id?{expectedVersion:version}:{}),product,warehouseStocks:p.product_type==='simple'?stockPayload(stocks):[],variants:p.product_type==='variable'?variants.map(v=>({...(v.id?{id:v.id,expectedVersion:v.expectedVersion}:{}),sku:v.sku||null,option_values:v.option_values,enabled:v.enabled,...pricesPayload(v),...dimensionPayload(v),image_url:v.images[0]||null,gallery_urls:v.images.length?v.images.slice(1):undefined,warehouseStocks:stockPayload(v.warehouseStocks)})):[]};
 const hash=JSON.stringify(payload);if(requestKey.current?.hash!==hash)requestKey.current={hash,key:crypto.randomUUID()};const d=await request(id?'products/'+id:'products',{...payload,requestKey:requestKey.current.key},id?'PATCH':'POST');hydrate(d,lookups);requestKey.current=null;setPublishProblems([]);setNotice(id?(archivePublish?'Data produk tersimpan. Setelah lengkap, tekan Publish ke Katalog.':'Produk dan stok tersimpan.'):'Draft produk dibuat. Aktifkan setelah semua data terverifikasi.');if(!id)router.replace('/admin/products/'+d.product.id);
 }catch(e){setError((e as Error).message+' Input Anda tetap tersimpan di form.');}finally{setBusy(false);}}
 async function changeState(){
  if(!id||!lookups)return;
  if(dirty.current){setError('Simpan perubahan form terlebih dahulu.');return;}
  if(!active&&new Set(images).size<3){
   setError('Tambahkan minimal 3 foto produk berbeda sebelum publikasi.');
   setPublishProblems(publicationHints('gallery_urls'));
   return;
  }
  setBusy(true);setError('');setPublishProblems([]);setNotice('');
  try{
   if(!active){
    const check=await request<{ready:number;results:{status:string;message?:string}[]}>('products/bulk/preview',{items:[{id,expectedVersion:version}]});
    if(check.ready!==1){
     const detail=check.results?.[0]?.message||'Data produk belum memenuhi persyaratan.';
     setPublishProblems(publicationHints(detail));
     setError('Produk belum bisa dipublikasikan. Periksa daftar perbaikan di bawah.');
     return;
    }
   }
   if(!window.confirm(active?'Nonaktifkan produk dan seluruh pilihan belanjanya?':'Semua pemeriksaan lulus. Publikasikan produk sekarang?'))return;
   const d=await request('products/'+id+'/state',{expectedVersion:version,active:!active});
   hydrate(d,lookups);setPublishProblems([]);
   setNotice(d.product.is_active?'Produk berhasil dipublikasikan.':'Produk disembunyikan.');
  }catch(e){const detail=(e as Error).message;setError(detail);if(!active)setPublishProblems(publicationHints(detail));}
  finally{setBusy(false);}
 }
 if(loading)return <p role="status">Memuat editor produk...</p>;
 if(!lookups)return <><CatalogNotice error={error}/><button onClick={()=>setRevision(x=>x+1)}>Coba lagi</button></>;
 return <form onSubmit={save} onChange={()=>{dirty.current=true}} className="vc-editor" aria-busy={busy} data-archive-publish={archivePublish?'true':undefined}>
 <div className="vc-toolbar"><h2>{id?'Edit Produk':'Tambah Produk'}</h2><div className="vc-actions"><Link className="vc-button" href="/admin/products/import">Impor Produk</Link><Link href="/admin/products" className="vc-button">Kembali ke daftar</Link></div></div>
 <CatalogNotice error={error} message={notice}/>
 {archivePublish&&<section className="vc-panel vc-archive-publish-guide" aria-label="Persiapan publish produk arsip">
   <span className="vc-archive-eyebrow">ARSIP → KATALOG</span>
   <h2>{active?'Produk sudah tayang':'Lengkapi produk sebelum Publish ke Katalog'}</h2>
   <p>Nama dan foto arsip yang tervalidasi sudah disalin. Ini adalah produk operasional tersendiri; arsip aslinya tetap utuh. Tidak ada harga atau stok historis yang otomatis dijadikan nilai jual.</p>
   {!active&&<ol>
     <li>Periksa nama, isi SKU dan deskripsi produk yang benar.</li>
     <li>Verifikasi kategori, harga jual, berat/dimensi, serta stok pada gudang aktif.</li>
     <li>Pastikan ada minimal 3 foto berbeda; unggah tambahan bila perlu.</li>
     <li>Klik <strong>Simpan perubahan</strong>, lalu <strong>Publish ke Katalog</strong> untuk menayangkan produk.</li>
   </ol>}
   <Link href="/admin/products/arsip">Kembali ke Produk Arsip</Link>
 </section>}
 <section id="catalog-info" className="vc-panel"><h2>Informasi produk</h2><div className="vc-grid"><label className="vc-wide">Nama produk<input required maxLength={255} value={p.name} onChange={e=>field('name',e.target.value)}/></label><label>Slug<input required maxLength={120} value={p.slug} onChange={e=>field('slug',e.target.value)}/></label><label>Jenis produk<select disabled={busy} aria-describedby="catalog-product-type-help" value={p.product_type} onChange={e=>{e.stopPropagation();changeProductType(e.target.value)}}><option value="simple">Simple / satu SKU</option><option value="variable">Variasi / beberapa SKU</option></select><small id="catalog-product-type-help">{id?'Jenis dapat diubah pada draft tanpa stok, reservasi, riwayat pesanan, atau SKU varian tersimpan. Untuk produk dengan data tersebut, buat produk baru agar datanya tetap utuh.':'Pilih satu SKU atau beberapa varian. Simpan sebagai draft setelah datanya sesuai.'}</small></label><label>SKU {p.product_type==='variable'?'induk (opsional)':''}<input maxLength={64} value={p.sku} onChange={e=>field('sku',e.target.value.toUpperCase())}/></label><label>Brand (opsional)<select value={p.brand_id} onChange={e=>field('brand_id',e.target.value)}><option value="">Tanpa brand</option>{lookups.brands.map(b=><option key={b.id} value={b.id}>{b.name}{b.is_active?'':' (nonaktif)'}</option>)}</select></label><label className="vc-wide">Deskripsi<textarea rows={6} maxLength={20000} value={p.description} onChange={e=>field('description',e.target.value)}/></label><label className="vc-wide">Pengelola barang<select value={p.fulfillment_owner_brand_id} onChange={e=>field('fulfillment_owner_brand_id',e.target.value)}><option value="">Vapmart / dikelola internal</option>{lookups.brands.filter(b=>b.is_active).map(b=><option key={b.id} value={b.id}>Partner: {b.name}</option>)}</select><small>Terpisah dari merek. Pengelola menentukan akses partner dan fulfillment. Riwayat pesanan lama tetap mengikuti pemilik saat pesanan dibuat.</small></label></div></section>
 <section id="catalog-categories" className="vc-panel"><h2>Kategori</h2><p className="vc-muted">Kategori pertama yang dipilih menjadi kategori utama.</p><div className="vc-cats">{lookups.categories.filter(c=>c.is_active).map(c=><label key={c.id} className="vc-check"><input type="checkbox" checked={cats.includes(c.id)} onChange={e=>setCats(prev=>e.target.checked?[...prev,c.id]:prev.filter(id=>id!==c.id))}/>{c.name}{cats[0]===c.id?' (utama)':''}</label>)}</div><Link href="/admin/products/categories">Kelola kategori</Link></section>
 {!active&&<p className="vc-publication-note"><strong>Sebelum publish:</strong> periksa SKU {p.product_type==='variable'?'setiap varian aktif':'produk'}, deskripsi, minimal 3 foto berbeda, harga jual lebih dari Rp0, berat dan dimensi, kategori aktif, serta stok yang tercatat pada gudang aktif untuk pengiriman. Data belum lengkap boleh disimpan sebagai Draft.</p>}
 <section id="catalog-images" className="vc-panel"><h2>Gambar produk</h2><ImagesField productGallery value={images} onChange={v=>{setImages(v);dirty.current=true}}/></section>
 {p.product_type==='simple'&&<section id="catalog-pricing" className="vc-panel"><h2>Harga dan promo</h2><PriceFields value={p} onChange={field}/></section>}
 <section id="catalog-dimensions" className="vc-panel"><h2>Berat dan dimensi {p.product_type==='variable'?'default varian':''} <small className="vc-publication-required">{p.product_type==='variable'?'(wajib pada tiap varian aktif)':'(wajib sebelum publish)'}</small></h2><p className="vc-muted">{p.product_type==='variable'?'Isi sebagai nilai default untuk semua varian, atau lengkapi berat dan 3 dimensi pada masing-masing varian aktif.':'Berat (gram), panjang, lebar, dan tinggi (cm) wajib diisi dengan nilai lebih dari 0 sebelum produk diterbitkan.'} Data ini boleh belum lengkap saat menyimpan Draft, tetapi tidak boleh kosong saat Publish.</p><div className="vc-grid vc-grid-3">{[['weight_grams','Berat (gram)'],['length_cm','Panjang (cm)'],['width_cm','Lebar (cm)'],['height_cm','Tinggi (cm)']].map(([k,label])=><label key={k}>{label}<input type="number" min="1" step={k==='weight_grams'?1:'any'} value={p[k]} onChange={e=>field(k,e.target.value)}/></label>)}</div></section>
 {p.product_type==='simple'?<section id="catalog-stock" className="vc-panel"><h2>Stok per gudang</h2><StockFields lookups={lookups} value={stocks} onChange={setStocks}/></section>:<section id="catalog-stock" className="vc-panel"><h2>Variasi produk</h2><p className="vc-muted">Maksimal tiga atribut dan 200 kombinasi. Harga dan stok tersimpan pada SKU varian, tidak digandakan pada induk.</p>{attrs.map((a,i)=><div className="vc-grid vc-variant" key={i}><label>Nama atribut {i+1}<input value={a.name} maxLength={40} placeholder="Warna / Ukuran / Material" onChange={e=>setAttrs(prev=>prev.map((x,n)=>n===i?{...x,name:e.target.value}:x))}/></label><label>Pilihan, pisahkan koma<input value={a.values} placeholder="Hitam, Putih" onChange={e=>setAttrs(prev=>prev.map((x,n)=>n===i?{...x,values:e.target.value}:x))}/></label><button type="button" disabled={variants.some(v=>v.id)} onClick={()=>setAttrs(prev=>prev.filter((_,n)=>n!==i))}>Hapus atribut</button></div>)}<div className="vc-actions"><button type="button" disabled={attrs.length>=3} onClick={()=>setAttrs(prev=>[...prev,{name:'',values:''}])}>Tambah atribut</button><button type="button" className="vc-primary" onClick={generate}>Buat / perbarui kombinasi</button></div>
 {variants.map((v,i)=><details className={'vc-variant vc-variant-card '+(v.enabled?'is-active':'is-inactive')} key={v.id||JSON.stringify(v.option_values)} open={variants.length===1}><summary><span className={'vc-variant-status '+(v.enabled?'is-active':'')}>{v.enabled?'AKTIF':'NONAKTIF'}</span><strong>{Object.values(v.option_values).join(' / ')}</strong><span>{v.sku?'SKU '+v.sku:'SKU belum diisi'} · Rp{Number(v.price_idr||0).toLocaleString('id-ID')} · stok {v.warehouseStocks?.reduce((n:number,x:any)=>n+(x.onHand===''?x.expectedOnHand:Number(x.onHand)||0),0)||0}</span></summary><p className="vc-muted">Harga, SKU, gambar dan stok di bawah berlaku khusus untuk varian ini.</p><div className="vc-grid"><label>SKU varian<input aria-label={'SKU varian '+(i+1)} value={v.sku} maxLength={64} onChange={e=>updateVariant(i,'sku',e.target.value.toUpperCase())}/></label><label className="vc-switch"><input type="checkbox" checked={v.enabled} onChange={e=>updateVariant(i,'enabled',e.target.checked)}/><span>Status varian: <strong>{v.enabled?'Aktif':'Nonaktif'}</strong></span></label></div><PriceFields prefix={'Varian '+(i+1)+' '} value={v} onChange={(k,val)=>updateVariant(i,k,val)}/><div className="vc-grid"><p className="vc-muted vc-wide">Override berat/dimensi varian (opsional). Kosongkan bila ingin mengikuti nilai default produk.</p>{[['weight_grams','Berat (gram)'],['length_cm','Panjang (cm)'],['width_cm','Lebar (cm)'],['height_cm','Tinggi (cm)']].map(([k,label])=><label key={k}>{label}<input type="number" min="1" step={k==='weight_grams'?1:'any'} value={v[k]} onChange={e=>updateVariant(i,k,e.target.value)}/></label>)}</div><details><summary>Gambar khusus varian (opsional)</summary><ImagesField value={v.images} onChange={val=>updateVariant(i,'images',val)}/></details><StockFields lookups={lookups} value={v.warehouseStocks} onChange={val=>updateVariant(i,'warehouseStocks',val)}/>{!v.id&&<button type="button" className="vc-danger" onClick={()=>setVariants(prev=>prev.filter((_,n)=>n!==i))}>Hapus kombinasi baru</button>}</details>)}
 </section>}
 <CatalogContentReview id={id} version={version} isDirty={()=>dirty.current} onDecision={()=>setRevision(x=>x+1)}/>
 {publishProblems.length>0&&<section className="vc-panel vc-publish-checklist" role="alert" aria-label="Syarat publikasi yang belum terpenuhi">
   <h3>Perbaiki sebelum publish</h3><p>Produk tetap Draft hingga semua pemeriksaan lulus. Pilih bagian untuk memperbaiki datanya.</p>
   <ul>{publishProblems.map((problem,i)=><li key={i}><a href={problem.anchor}>{problem.text}</a></li>)}</ul>
  </section>}
  <div className="vc-editor-bar"><span>{active?'Produk tayang':'Draft / belum tayang'}</span><div className="vc-actions">{id&&<button disabled={busy} type="button" onClick={changeState}>{active?'Nonaktifkan':archivePublish?'Publish ke Katalog':'Publikasikan'}</button>}<button className="vc-primary" disabled={busy} type="submit">{busy?'Menyimpan...':id?'Simpan perubahan':'Simpan draft'}</button></div></div>
 </form>;
}
