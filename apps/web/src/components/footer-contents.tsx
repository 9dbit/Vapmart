import Link from 'next/link';
import type {SocialPlatform,WebsiteConfig} from '@/lib/content-types';
import {BrandLogo} from './brand-logo';
import {Icon} from './store-icon';
import {SocialIcon} from './social-icon';
import '../app/footer-news.css';

const socialLabels:Record<SocialPlatform,string>={facebook:'Facebook',instagram:'Instagram',youtube:'YouTube',tiktok:'TikTok'};
const socialHosts:Record<SocialPlatform,string[]>={facebook:['facebook.com','fb.com'],instagram:['instagram.com'],youtube:['youtube.com','youtu.be'],tiktok:['tiktok.com']};
function socialHref(platform:SocialPlatform,value:string){
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&socialHosts[platform].some(host=>url.hostname===host||url.hostname.endsWith('.'+host))&&url.pathname!=='/'?url.href:null;}
  catch{return null;}
}

export function FooterContents({config}:{config:WebsiteConfig}){
  const socialLinks=(Object.keys(socialLabels) as SocialPlatform[]).flatMap(platform=>{const href=socialHref(platform,config.socials[platform]);return href?[{platform,href}]:[];});
  return <footer className="legacy-footer vm-reference-footer vm-content-footer">
    <div className="main-container vm-reference-footer-grid">
      <div className="vm-footer-intro"><BrandLogo variant="footer"/><p>{config.footerText}</p>
        {socialLinks.length>0&&<><h3>Ikuti Kami</h3><div className="vm-footer-social">{socialLinks.map(({platform,href})=><a href={href} key={platform} target="_blank" rel="noopener noreferrer" aria-label={socialLabels[platform]+' Vapmart (buka tab baru)'} title={socialLabels[platform]}><SocialIcon platform={platform}/></a>)}</div></>}
      </div>
      <div className="vm-footer-links"><h3>Jelajahi</h3><Link href="/catalog">Katalog</Link><Link href="/brand-partner">Brand Partner</Link><Link href="/member-2">Member</Link><Link href="/akun">Akun Saya</Link><Link href="/pesanan">Transaksi</Link><Link href="/favorit">Favorit</Link></div>
      <div className="vm-footer-links"><h3>Informasi</h3><Link href="/keranjang-2">Keranjang</Link><p>Metode pembayaran di checkout</p><Link href="/berita" className="vm-footer-news-link">Berita</Link></div>
      <div className="vm-footer-support"><div className="vm-footer-support-title"><h3>Pusat Bantuan</h3></div><a className="vm-whatsapp" href="https://wa.me/6285232324824" target="_blank" rel="noopener noreferrer"><span className="vm-wa-icon"><Icon name="whatsapp"/></span><span><strong>Chat WhatsApp</strong><small>+62 852-3232-4824</small></span></a></div>
    </div>
    <div className="main-container vm-footer-powered">Powered by <BrandLogo variant="powered"/></div>
  </footer>;
}
