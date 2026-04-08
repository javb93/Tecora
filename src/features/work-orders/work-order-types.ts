export type WorkOrder = {
  id: string;
  organizationId: string;
  workOrderId: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  customerAddress: string;
  jobDate: string;
  status?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
};

export type ListWorkOrdersResponse = {
  workOrders: WorkOrder[];
};
