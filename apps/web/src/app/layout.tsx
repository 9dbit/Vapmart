import type {Metadata} from 'next';
import {CartProvider} from '@/lib/cart';
import {CustomerAuthProvider} from '@/lib/customer-auth';
import {WishlistProvider} from '@/lib/wishlist';
import {VapmartCare} from '@/components/vapmart-care';
import {SiteHeader} from '@/components/site-header';
import {StorefrontChrome} from '@/components/storefront-chrome';
import {ThemeProvider} from '@/lib/theme';
import {StorefrontFooter} from '@/components/storefront-footer';
import './globals.css';
import './legacy.css';
import './brand.css';
import './parity.css';
import './reference.css';
import './checkpoint10.css';
import './modern.css';
import './modern-fixes.css';
import './checkpoint13.css';
import './trendora.css';
import './cp21.css';
import './cp22.css';
import './cp23.css';
import './cp23-details.css';
import './cp23-member.css';
import './cp23-commerce.css';
import './cp23-shell.css';
import './cp24-logo.css';
import './storefront-collection.css';
import './member-obsidian.css';
import './home-compact.css';
import './hero-account-polish.css';
import './product-typography.css';
import './product-detail-v2.css';
import './account-transactions-favorites.css';
import './club-compact.css';
import './product-detail-v3.css';
import './chatvice-bottom-anchor.css';
import './product-shipping-v4.css';
import './product-shipping-v5.css';
import './shipping-emblems.css';
import './storefront-loading.css';
// Runs before React hydration, preventing a bright flash on dark-theme return visits.
const initialThemeScript="(function(){var root=document.documentElement;var pref='light';try{var stored=localStorage.getItem('vapmart.color-mode.v1');if(stored==='dark'||stored==='light'||stored==='system')pref=stored}catch(e){}var system=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;var resolved=pref==='system'?(system?'dark':'light'):pref;root.setAttribute('data-vapmart-color-mode',resolved);root.style.colorScheme=resolved;var meta=document.querySelector('meta[name=theme-color]');if(meta)meta.content=resolved==='dark'?'#131317':'#ffffff'})();";
export const metadata:Metadata={
 metadataBase:new URL('https://vapmart.id'),
 title:{default:'VapMart | Produk dan Aksesori Pilihan',template:'%s | VapMart'},
 description:'Temukan produk dan aksesori pilihan, informasi pengiriman, dan artikel terbaru di Vapmart.',
 applicationName:'Vapmart',
 openGraph:{type:'website',siteName:'Vapmart',locale:'id_ID',title:'Vapmart',description:'Produk dan aksesori pilihan di Vapmart.',url:'https://vapmart.id'},
 robots:{index:true,follow:true},
};
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="id" suppressHydrationWarning><head><meta name="theme-color" content="#ffffff"/>
    {/* The real widget loads after hydration in VapmartCare. This server-rendered
        merchant-specific marker lets Chatvice's non-JS domain validator confirm
        the installed integration without executing storefront JavaScript. */}
    <meta name="chatvice-widget-embed" data-merchant-id="m_d74410c444e2726c" content="https://chatvice.app/api/widget/chatvice.js?merchant=m_d74410c444e2726c"/><script id="vapmart-theme-init" dangerouslySetInnerHTML={{__html:initialThemeScript}}/></head><body data-vapmart-theme="member-cp22" data-vapmart-theme-options="cp23"><ThemeProvider><CustomerAuthProvider><CartProvider><WishlistProvider><StorefrontChrome><SiteHeader/></StorefrontChrome><VapmartCare/>{children}
    <StorefrontChrome><StorefrontFooter/></StorefrontChrome>
  </WishlistProvider></CartProvider></CustomerAuthProvider></ThemeProvider></body></html>;
}
