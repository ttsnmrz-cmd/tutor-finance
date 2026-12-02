import {ui} from '../i18n';
import './loading.css';
export function LoadingIndicator({label='Loading',overlay=false}:{label?:string;overlay?:boolean}){
 return <div className={'page-loader'+(overlay?' page-loader-overlay':'')} role="status" aria-label={ui(label)}><span className="loading-spinner" aria-hidden="true"/></div>;
}

/** Compact local loading state; the surrounding image area stays in the layout. */
export function ImageLoadingIndicator({labeling=false}:{labeling?:boolean}){
 return <span className={'mb-image-loading'+(labeling?' mb-image-loading-labeling':'')} role="status" aria-label={ui('Loading image…')}><span className="loading-spinner" aria-hidden="true"/></span>;
}
