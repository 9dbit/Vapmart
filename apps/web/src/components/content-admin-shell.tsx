'use client';
import type {ReactNode} from 'react';
import {CatalogAdminShell,useCatalogAdmin} from './catalog-admin-shell';
export const useContentAdmin=useCatalogAdmin;
export function ContentAdminShell({children,section}:{children:ReactNode;section:'articles'|'website'}){
  return <CatalogAdminShell section={section} requestScope="content">{children}</CatalogAdminShell>;
}
