// Reversible kill switch for the legacy live cursor transport. Drawing and text markers are independent.
export const MOVING_POINTER_SYNC_ENABLED:boolean=false;
export const allowsPointerEvent=(type:unknown)=>MOVING_POINTER_SYNC_ENABLED||type!=='pointer';
