import {ContentAdminShell} from '@/components/content-admin-shell';
import '../../berita/news.css';
import './articles-admin.css';
export default function ArticlesLayout({children}:{children:React.ReactNode}){return <ContentAdminShell section="articles">{children}</ContentAdminShell>;}
