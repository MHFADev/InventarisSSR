export type Role = "owner" | "admin" | "staff" | "viewer";
export type ItemType = "fixed_asset" | "consumable";
export type Condition = "good" | "minor_damage" | "major_damage" | "lost" | "disposed";
export type ItemStatus = "available" | "borrowed" | "maintenance" | "retired";

export interface Profile { id: string; email: string; full_name: string; role: Role; is_active: boolean; created_at?: string }
export interface Location { id: string; parent_id: string | null; code: string; name: string; notes?: string; deleted_at?: string | null }
export interface Category { id: string; parent_id: string | null; name: string; default_type: ItemType; notes?: string; deleted_at?: string | null }
export interface Unit { id: string; code: string; name: string; base_unit_id?: string | null; conversion_factor?: number }
export interface Item {
  id: string; item_type: ItemType; code: string; serial_number: string | null;
  name: string; category_id: string | null; location_id: string | null; unit_id: string | null;
  condition: Condition; status: ItemStatus; purchase_price: number; salvage_value: number;
  useful_life_months: number | null; purchase_date: string | null; warranty_end_date: string | null;
  min_stock: number; current_stock: number; notes: string; photo_urls?: string[];
  deleted_at?: string | null; created_at?: string;
}
export interface Batch { id: string; item_id: string; location_id: string | null; batch_code: string; expiry_date: string | null; unit_cost: number; qty_cached: number }
export interface Movement { id: string; item_id: string; batch_id?: string | null; movement_type: "in" | "out" | "transfer" | "adjust"; qty_delta: number; from_location_id?: string | null; to_location_id?: string | null; ref_doc: string; notes: string; performed_by?: string | null; created_at: string }
export interface Loan { id: string; item_id: string; borrower_name: string; borrower_contact: string; borrower_unit: string; checkout_at: string; due_at: string; checkin_at: string | null; checkout_condition: string; checkin_condition: string | null; status: "active" | "returned" | "lost"; notes: string }
export interface Maintenance { id: string; item_id: string; schedule_date: string; completed_date: string | null; interval_months: number | null; vendor: string; cost: number; description: string; status: "scheduled" | "in_progress" | "done" | "cancelled" }
export interface OpnameSession { id: string; title: string; location_id: string | null; status: "draft" | "submitted" | "approved" | "cancelled"; notes: string; created_by?: string | null; approved_by?: string | null; approved_at?: string | null; created_at: string }
export interface OpnameEntry { id: string; session_id: string; item_id: string; expected_qty: number; counted_qty: number | null; found_location_id: string | null; notes: string }
export interface AuditLog { id: string; user_id: string | null; action: string; entity_type: string; entity_id: string; before_json: unknown; after_json: unknown; device_name?: string; created_at: string }

export interface AppData {
  profiles: Profile[]; locations: Location[]; categories: Category[]; units: Unit[];
  items: Item[]; batches: Batch[]; movements: Movement[]; loans: Loan[];
  maintenance: Maintenance[]; opnameSessions: OpnameSession[]; opnameEntries: OpnameEntry[];
  audit: AuditLog[]; settings: Record<string, unknown>;
}
export const emptyData = (): AppData => ({
  profiles: [], locations: [], categories: [], units: [], items: [], batches: [],
  movements: [], loans: [], maintenance: [], opnameSessions: [], opnameEntries: [],
  audit: [], settings: {},
});
export const roleLabel: Record<Role, string> = { owner: "Owner", admin: "Admin", staff: "Staff", viewer: "Viewer" };
export const conditionLabel: Record<string, string> = { good: "Baik", minor_damage: "Rusak ringan", major_damage: "Rusak berat", lost: "Hilang", disposed: "Dihapuskan" };
export const statusLabel: Record<string, string> = { available: "Tersedia", borrowed: "Dipinjam", maintenance: "Maintenance", retired: "Retired" };
