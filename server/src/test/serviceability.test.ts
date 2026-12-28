import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SHOP_NAME,
  SHOP_LOCATION,
  SHOP_PINCODE,
  MAP_LINK,
  SHOP_DIRECTIONS_URL,
  HOME_ADDRESS,
  SHOP_ADDRESS,
} from '../config/addresses';
import {
  DEFAULT_DELIVERY_SETTINGS,
  calculateHaversineDistanceKm,
  checkDeliveryServiceability,
} from '../services/serviceability';

describe('Server Geospatial Config, Haversine Formula & Serviceability', () => {
  it('stores SHOP_NAME, SHOP_ADDRESS, SHOP_LOCATION, and MAP_LINK cleanly without adding HOME_ADDRESS', () => {
    assert.equal(SHOP_NAME, 'YOYO CAKES');
    assert.equal(
      SHOP_ADDRESS,
      '13, Barathi AVENUE, Seryampalayam Main Road, Vellanaipatti, Sarkarsamakulam block, Coimbatore, Tamil Nadu – 641048'
    );
    assert.deepEqual(SHOP_LOCATION, { lat: 11.1016361, lng: 77.0783276 });
    assert.equal(MAP_LINK, 'https://maps.app.goo.gl/gAakYiJ22cYd9QMZA');
    assert.equal(SHOP_DIRECTIONS_URL, MAP_LINK);
    assert.equal(HOME_ADDRESS, 'TODO');
    assert.equal(SHOP_PINCODE, '641048');

    assert.equal(DEFAULT_DELIVERY_SETTINGS.storeName, SHOP_NAME);
    assert.equal(DEFAULT_DELIVERY_SETTINGS.storeAddress, SHOP_ADDRESS);
    assert.equal(DEFAULT_DELIVERY_SETTINGS.pickupAddress, SHOP_ADDRESS);
    assert.equal(DEFAULT_DELIVERY_SETTINGS.latitude, 11.1016361);
    assert.equal(DEFAULT_DELIVERY_SETTINGS.longitude, 77.0783276);
  });

  it('accepts pincode 641048 and uses Haversine straight-line distance cleanly', async () => {
    const pin641048Res = await checkDeliveryServiceability(
      0,
      0,
      400,
      'delivery',
      DEFAULT_DELIVERY_SETTINGS,
      '641048'
    );
    assert.equal(pin641048Res.serviceable, true);
    assert.equal(pin641048Res.storeLocation.name, SHOP_NAME);
    assert.equal(pin641048Res.storeLocation.address, SHOP_ADDRESS);

    const targetLat = 11.15;
    const targetLng = 77.12;
    const expectedKm = Number(
      calculateHaversineDistanceKm(
        SHOP_LOCATION.lat,
        SHOP_LOCATION.lng,
        targetLat,
        targetLng
      ).toFixed(2)
    );

    const deliveryRes = await checkDeliveryServiceability(
      targetLat,
      targetLng,
      400,
      'delivery',
      DEFAULT_DELIVERY_SETTINGS
    );
    assert.equal(deliveryRes.serviceable, true);
    assert.equal(deliveryRes.distanceKm, expectedKm);
    assert.equal(deliveryRes.distanceLabel, 'straight-line distance');
    assert.equal(deliveryRes.storeLocation.latitude, SHOP_LOCATION.lat);
    assert.equal(deliveryRes.storeLocation.longitude, SHOP_LOCATION.lng);

    // Coordinates inside old Coimbatore hub bounding box now resolve to single SHOP_LOCATION
    const oldCoimbatoreCoordsRes = await checkDeliveryServiceability(
      11.0168,
      76.9675,
      400,
      'delivery',
      DEFAULT_DELIVERY_SETTINGS
    );
    const expectedFromCbeKm = Number(
      calculateHaversineDistanceKm(SHOP_LOCATION.lat, SHOP_LOCATION.lng, 11.0168, 76.9675).toFixed(2)
    );
    assert.equal(oldCoimbatoreCoordsRes.storeLocation.latitude, SHOP_LOCATION.lat);
    assert.equal(oldCoimbatoreCoordsRes.storeLocation.longitude, SHOP_LOCATION.lng);
    assert.equal(oldCoimbatoreCoordsRes.distanceKm, expectedFromCbeKm);
    assert.equal(oldCoimbatoreCoordsRes.distanceLabel, 'straight-line distance');
  });
});
