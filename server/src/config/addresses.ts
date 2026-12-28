/**
 * Centralized address and geospatial configuration for YOYO CAKES server.
 * Kept in exact sync with src/config/addresses.ts.
 * Do not invent or expose HOME_ADDRESS on public storefront pages.
 */
export const HOME_ADDRESS = 'TODO';

export const SHOP_NAME = 'YOYO CAKES';
export const SHOP_ADDRESS =
  '13, Barathi AVENUE, Seryampalayam Main Road, Vellanaipatti, Sarkarsamakulam block, Coimbatore, Tamil Nadu – 641048';
export const SHOP_PINCODE = '641048';
export const SHOP_CITY = 'Coimbatore';
export const SHOP_STATE = 'Tamil Nadu';

export const SHOP_LOCATION = {
  lat: 11.1016361,
  lng: 77.0783276,
} as const;

export const MAP_LINK = 'https://maps.app.goo.gl/gAakYiJ22cYd9QMZA';
export const SHOP_DIRECTIONS_URL = MAP_LINK;

export const ADDRESS_CONFIG = {
  HOME_ADDRESS,
  SHOP_NAME,
  SHOP_ADDRESS,
  SHOP_PINCODE,
  SHOP_CITY,
  SHOP_STATE,
  SHOP_LOCATION,
  MAP_LINK,
  SHOP_DIRECTIONS_URL,
} as const;
