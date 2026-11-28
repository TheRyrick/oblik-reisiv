/** Дані СТО — ті самі поля, що в таблицях supabase/sto.sql (числа вже перетворені на number). */

export type Status = 'new' | 'work' | 'parts' | 'ready' | 'done' | 'cancelled';
export type PartSource = 'stock' | 'bm' | 'other';
export type PayMethod = 'cash' | 'card' | 'bank';

export interface Member {
  user_id: string;
  name: string;
  initial: string;
  role: 'owner' | 'partner';
}

export interface Settings {
  rate: number;
  markup: number;
}

export interface Client {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  created_at: string;
}

export interface Vehicle {
  id: string;
  client_id: string | null;
  plate: string;
  make_model: string | null;
  year: number | null;
  color: string | null;
  kind: string | null;
  engine: string | null;
  vin: string | null;
  reg_info: string | null;
  created_at: string;
}

export interface Work {
  id: string;
  order_id: string;
  name: string;
  hours: number;
  rate: number;
  worker_id: string | null;
  done: boolean;
  position: number;
}

export interface Part {
  id: string;
  order_id: string;
  name: string;
  article: string | null;
  qty: number;
  price: number;
  cost: number | null;
  source: PartSource;
  position: number;
}

export interface Payment {
  id: string;
  order_id: string;
  amount: number;
  method: PayMethod;
  paid_at: string;
}

export interface Order {
  id: string;
  number: number;
  vehicle_id: string;
  client_id: string | null;
  status: Status;
  master_id: string | null;
  complaint: string | null;
  mileage: number | null;
  parts_discount: number;
  approved_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  vehicle: Vehicle;
  client: Client | null;
  works: Work[];
  parts: Part[];
  payments: Payment[];
}

export type OrderPatch = Partial<Pick<Order, 'status' | 'master_id' | 'complaint' | 'mileage' | 'parts_discount' | 'approved_at' | 'closed_at'>>;
export type WorkInput = Pick<Work, 'name' | 'hours'> & Partial<Pick<Work, 'worker_id' | 'done'>>;
export type WorkPatch = Partial<Pick<Work, 'name' | 'hours' | 'worker_id' | 'done'>>;
export type PartInput = Pick<Part, 'name' | 'qty' | 'price'> & Partial<Pick<Part, 'article' | 'cost' | 'source'>>;
export type PartPatch = Partial<Pick<Part, 'name' | 'article' | 'qty' | 'price' | 'cost' | 'source'>>;

/** Дані про машину з реєстру МВС (через серверну функцію plate-lookup). */
export interface RegistryInfo {
  found: boolean;
  error?: 'not_configured' | 'failed' | 'limit' | 'auth' | 'forbidden';
  make_model?: string | null;
  year?: number | null;
  color?: string | null;
  kind?: string | null;
  engine?: string | null;
  vin?: string | null;
  reg_info?: string | null;
}

/** Машина, яка вже була на СТО. */
export interface KnownVehicle {
  vehicle: Vehicle;
  client: Client | null;
  visits: number;
  last: { number: number; created_at: string; title: string } | null;
}

export interface IntakeInput {
  plate: string;
  make_model: string;
  year: number | null;
  color: string;
  kind: string;
  engine: string;
  vin: string;
  reg_info: string;
  client_id: string | null;
  client_name: string;
  client_phone: string;
  mileage: number | null;
  master_id: string | null;
  complaint: string;
}

export interface ClientRow extends Client {
  vehicles: Pick<Vehicle, 'id' | 'plate' | 'make_model'>[];
  visits: number;
  owe: number;
  last_visit: string | null;
  in_service: boolean;
}

export interface WorkTemplate {
  name: string;
  hours: number;
  uses: number;
}

export interface StoApi {
  /** Поточний учасник СТО або null, якщо в цього акаунта немає доступу. */
  me(): Promise<Member | null>;
  members(): Promise<Member[]>;
  settings(): Promise<Settings>;
  /** Наряди для дошки: усі незакриті + видані сьогодні. */
  boardOrders(): Promise<Order[]>;
  /** Видані (закриті) наряди від вказаної дати. */
  doneSince(iso: string): Promise<Order[]>;
  order(id: string): Promise<Order | null>;
  findVehicle(plate: string): Promise<KnownVehicle | null>;
  registryLookup(plate: string): Promise<RegistryInfo>;
  createIntake(input: IntakeInput): Promise<string>;
  updateOrder(id: string, patch: OrderPatch): Promise<void>;
  addWork(orderId: string, w: WorkInput, rate: number): Promise<void>;
  updateWork(id: string, patch: WorkPatch): Promise<void>;
  deleteWork(id: string): Promise<void>;
  addPart(orderId: string, p: PartInput): Promise<void>;
  updatePart(id: string, patch: PartPatch): Promise<void>;
  deletePart(id: string): Promise<void>;
  addPayment(orderId: string, amount: number, method: PayMethod): Promise<void>;
  deletePayment(id: string): Promise<void>;
  clients(): Promise<ClientRow[]>;
  workTemplates(): Promise<WorkTemplate[]>;
  /** Підписка на зміни від іншого учасника. Повертає функцію відписки. */
  subscribe(onChange: () => void): () => void;
  signOut(): Promise<void>;
}
