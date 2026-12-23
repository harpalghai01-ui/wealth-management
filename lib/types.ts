export type Kind = "mf" | "stock" | "etf" | "fd";

export type ActivityItem = {
  id: string;
  type: string;
  occurredOn: string;
  summary: string;
  amountIn: number | null;
  amountOut: number | null;
  portfolioId: string | null;
  investmentId: string | null;
  trancheId: string | null;
};

export type SecurityLot = {
  id: string;
  startDate: string;
  unitsRemaining: number;
  lockEnd: string;
};

export type FdLot = {
  id: string;
  startDate: string;
  principalRemaining: number;
  annualRatePct: number;
  maturityDate: string;
};

export type TrancheDraft = {
  startDate: string;
  amount: number;
  units: number | null;
  buyPrice: number | null;
  maturityDate: string | null;
  annualRatePct: number | null;
};
