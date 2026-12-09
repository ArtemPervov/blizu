import {listingCategories} from './core-categories.js';

export function categoryIllustration(category:string){
  return `/images/abstract/${listingCategories.includes(category as typeof listingCategories[number])?category:'service'}.svg`;
}
export function isStockListingImage(image:string){
  return /^\/images\/(repair|food|auto|wellness|business|market|delivery|home)\.jpg$/.test(image);
}
