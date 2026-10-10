export const GEORGIA_ORIGIN='https://pulsia-georgia.trustmvs.com';
export function georgiaCanonicalUrl(href:string){const u=new URL(href);return GEORGIA_ORIGIN+u.pathname+u.search+u.hash;}
export function georgiaOriginAction(href:string,framed:boolean): 'redirect'|'open-directly'|'continue' {
 const u=new URL(href);if(!['a.trustmvs.com','pulsia-georgia.trustmvs.com'].includes(u.hostname))return 'continue';
 if(framed)return 'open-directly';return u.origin!==GEORGIA_ORIGIN?'redirect':'continue';
}
