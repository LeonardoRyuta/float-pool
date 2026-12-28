import { recentRoundTimes, type Deployment } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { pc } from "../../app/env";
import { useRest } from "../../app/queries";
import { PRIVATE } from "../../app/route";
import { EVERY } from "../actions/figures";

export const useRoundTimes = (d: Deployment | null) =>
  useQuery({ queryKey: ["round-times", d?.pool], enabled: useRest() && !!d, refetchInterval: EVERY * 5, queryFn: () => recentRoundTimes(pc, d!, PRIVATE ? 6 : 20) }).data;
