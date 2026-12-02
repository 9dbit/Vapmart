import {getWebsiteResult} from '@/lib/content-api';
import {FooterContents} from './footer-contents';

export async function StorefrontFooter(){
  const {config}=await getWebsiteResult();
  return <FooterContents config={config}/>;
}
