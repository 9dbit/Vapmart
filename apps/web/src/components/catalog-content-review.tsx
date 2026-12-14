'use client';
import {useEffect,useState} from 'react';
import {useCatalogAdmin} from './catalog-admin-shell';
type Review={settings:{mode:'all'|'flagged';version:number};items:{id:string;name:string;version:number;enabled:boolean;allowed:boolean;decision:string;current:boolean;reviewedAt?:string;reviewerId?:string;notes?:string;flags:string[]}[]};
export function CatalogContentReview({id,version,isDirty,onDecision}:{id?:string;version?:number;isDirty:()=>boolean;onDecision:()=>void}){
 const {request}=useCatalogAdmin();
 const [data,setData]=useState<Review|null>(null),[mode,setMode]=useState<'all'|'flagged'>('all'),[notes,setNotes]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[reload,setReload]=useState(0);
 useEffect(()=>{let live=true;setConfirmed(false);(async()=>{try{
  const d=id?await request<Review>('products/'+id+'/content-review'):{settings:await request<Review['settings']>('content-review-settings'),items:[]};
  if(live){setData(d);setMode(d.settings.mode);setError('');}
 }catch(e){if(live){setData(null);setError((e as Error).message);}}})();return()=>{live=false};},[id,version,reload]);
 async function configure(){if(!data)return;setBusy(true);setError('');setMessage('');try{
  const s=await request<Review['settings']>('content-review-settings',{mode,expectedVersion:data.settings.version},'PATCH');setData({...data,settings:s});setReload(x=>x+1);setMessage('Pengaturan tersimpan. Tidak ada produk yang otomatis dipublish.');
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function decide(decision:'approved'|'rejected'){
  if(!data||!id)return;
  if(isDirty()){setError('Simpan perubahan produk terlebih dahulu agar admin memeriksa isi terbaru.');return;}
  if(!confirmed||notes.trim().length<10){setError('Isi catatan minimal 10 karakter dan centang konfirmasi.');return;}
  if(decision==='rejected'&&!window.confirm('Tolak konten dan sembunyikan produk dari katalog jika sedang tayang?'))return;
  setBusy(true);setError('');setMessage('');try{
   await request('products/'+id+'/content-review',{decision,notes:notes.trim(),confirmed:true,versions:data.items.map(p=>({id:p.id,version:p.version}))});
   setConfirmed(false);setNotes('');setReload(x=>x+1);onDecision();
   setMessage(decision==='approved'?'Konten disetujui. Gunakan Publikasikan setelah persyaratan lainnya lengkap.':'Konten ditolak dan produk disembunyikan.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <section id="catalog-content-review" className="vc-panel" onChange={e=>e.stopPropagation()} aria-busy={busy}>
  <h2>Pemeriksaan konten oleh admin</h2>
  <p>Admin Vapmart menentukan apakah produk boleh dijual. Penanda kata membantu pemeriksaan; persetujuan tetap memerlukan foto, SKU, harga dan gudang yang lengkap.</p>
  {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {!data?<button type="button" onClick={()=>setReload(x=>x+1)}>Muat ulang pemeriksaan</button>:<>
   <details><summary>Konfigurasi pemeriksaan katalog</summary><p>Berlaku untuk publikasi berikutnya. Produk yang sudah tayang tidak otomatis disembunyikan.</p>
    <label>Produk yang membutuhkan persetujuan<select disabled={busy} value={mode} onChange={e=>setMode(e.target.value as 'all'|'flagged')}><option value="all">Semua produk — persetujuan admin wajib</option><option value="flagged">Produk ditandai filter — persetujuan admin wajib</option></select></label>
    <button type="button" disabled={busy||mode===data.settings.mode} onClick={configure}>Simpan konfigurasi</button>
   </details>
   {!id?<p>Simpan draft untuk melakukan pemeriksaan dan persetujuan.</p>:<>
    <p><strong>{data.items.filter(p=>p.enabled).every(p=>p.allowed)?'Konten memenuhi persyaratan review':'Menunggu pemeriksaan / persetujuan admin'}</strong></p>
    <ul>{data.items.map(p=><li key={p.id}><strong>{p.name}</strong>{!p.enabled?' (varian nonaktif)':''} — {p.decision==='rejected'?'Ditolak':p.decision==='approved'&&p.current?'Disetujui':p.decision==='approved'?'Isi berubah, tinjau ulang':'Belum diperiksa'}
     {p.flags.length>0&&<p>Penanda: {p.flags.join(', ')}. Bukan keputusan bahwa produk dilarang.</p>}
     {p.reviewedAt&&<p><small>Pemeriksa: {p.reviewerId} · {new Date(p.reviewedAt).toLocaleString('id-ID')} · {p.notes}</small></p>}
    </li>)}</ul>
    <label>Catatan pemeriksaan<textarea disabled={busy} value={notes} maxLength={1000} rows={3} placeholder="Jenis barang dan alasan keputusan admin." onChange={e=>setNotes(e.target.value)}/></label>
    <label className="vc-check"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Saya telah memeriksa produk, foto, dan semua variannya. Jika menyetujui, saya memastikan produk bukan barang terlarang.</label>
    <div className="vc-actions"><button type="button" disabled={busy||!confirmed||notes.trim().length<10} onClick={()=>decide('approved')}>Setujui konten</button><button type="button" className="vc-danger" disabled={busy||!confirmed||notes.trim().length<10} onClick={()=>decide('rejected')}>Tolak konten</button></div>
    <p><small>Perubahan nama, deskripsi, SKU, kategori, foto atau variasi perlu diperiksa ulang. Untuk mengubah konten produk tayang, nonaktifkan dahulu.</small></p>
   </>}
  </>}
 </section>;
}
