"use client";

import { useCallback, useState } from "react";
import { useAccount, useBalance, useReadContract } from "wagmi";
import { aevum, ERC20_ABI, LOW_GAS_THRESHOLD, USDC } from "./chain";

/** The connected wallet's USDC and gas (tQDAY) on Aevum, with a refresh that can be awaited. */
export function useWallet() {
  const { address } = useAccount();
  const usdc = useReadContract({
    address: USDC.address,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: aevum.id,
    query: { enabled: !!address, refetchInterval: 15_000 },
  });
  const gas = useBalance({ address, chainId: aevum.id, query: { enabled: !!address, refetchInterval: 15_000 } });
  const [refreshing, setRefreshing] = useState(false);

  const { refetch: refetchUsdc } = usdc;
  const { refetch: refetchGas } = gas;
  const refresh = useCallback(async () => {
    setRefreshing(true);
    // keep the spin visible long enough to read as "refreshed"
    await Promise.all([refetchUsdc(), refetchGas(), new Promise((r) => setTimeout(r, 700))]);
    setRefreshing(false);
  }, [refetchUsdc, refetchGas]);

  return {
    address,
    usdc: usdc.data,
    gas: gas.data?.value,
    lowGas: gas.data !== undefined && gas.data.value < LOW_GAS_THRESHOLD,
    isLoading: usdc.isLoading,
    isError: usdc.isError,
    refreshing,
    updatedAt: usdc.dataUpdatedAt,
    refresh,
  };
}
