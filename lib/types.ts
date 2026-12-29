export type PrintMode = "bw" | "color";
export type PaperSize = "A4" | "A3" | "A5" | "Legal" | "Letter";
export type PaperSide = "single" | "double";
export type Orientation = "portrait" | "landscape";
export type OrderStatus =
  | "submitted"
  | "pending"
  | "processing"
  | "printing"
  | "completed"
  | "failed"
  | "cancelled";

export type PrintSettings = {
  paperSize: PaperSize;
  mode: PrintMode;
  side: PaperSide;
  copies: number;
  orientation: Orientation;
  pageRange: string;
  scaling: "fit" | "actual";
};

export type PricingRule = {
  id?: string;
  paper_size: PaperSize;
  print_mode: PrintMode;
  paper_side: PaperSide;
  price_per_page: number;
  duplex_multiplier: number;
  active?: boolean;
};

export type OrderFileInput = {
  name: string;
  size: number;
  type: string;
  pageCount: number;
};

export type AdminOrder = {
  id: string;
  updated_at: string;
  delete_at?: string | null;
  print_jobs: {
    status: string;
    created_at?: string;
    bridge_message?: string;
  }[];
  public_id: string;
  created_at: string;
  status: OrderStatus;
  customer_name: string | null;
  customer_mobile_masked: string | null;
  estimated_amount: number;
  final_amount: number | null;
  settings: PrintSettings;
  special_instructions: string | null;
  order_files: Array<{
    id: string;
    original_name: string;
    page_count: number;
    mime_type: string;
  }>;
};
