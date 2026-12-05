import {
  bytesToHex,
  encodeFunctionData,
  keccak256,
  stringToBytes,
} from "viem";
import { namehash } from "viem/ens";
import { ensTextLookupAbi, permissionedResolverAbi } from "./contracts";

/**
 * DNS wire-format encoding required by ENSv2 PermissionedResolver & UniversalResolver.
 * Example: "order-01.boundorder.eth" -> 0x08order-010aboundorder03eth00
 */
export function dnsEncodeName(name: string): `0x${string}` {
  const normalized = name.trim().toLowerCase().replace(/\.$/, "");
  if (!normalized) return "0x00";
  const labels = normalized.split(".");
  const chunks: Uint8Array[] = [];
  for (const label of labels) {
    const bytes = stringToBytes(label);
    if (bytes.length === 0 || bytes.length > 63) {
      throw new Error(`Invalid DNS label "${label}" in name "${name}"`);
    }
    chunks.push(new Uint8Array([bytes.length]), bytes);
  }
  chunks.push(new Uint8Array([0]));
  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return bytesToHex(out);
}

/**
 * Computes the ENSv2 PermissionedResolverLib.resource(string key) = uint256(keccak256(bytes(key)))
 */
export function textKeyResource(key: string): bigint {
  return BigInt(keccak256(stringToBytes(key)));
}

/**
 * Encodes PermissionedResolver.setText(dnsName, key, value) calldata.
 * Also used as the `setter` payload for `grantSetterRoles(setter, account)`.
 */
export function encodeSetTextCalldata(
  fullName: string,
  key: string,
  value = ""
): `0x${string}` {
  return encodeFunctionData({
    abi: permissionedResolverAbi,
    functionName: "setText",
    args: [dnsEncodeName(fullName), key, value],
  });
}

/**
 * Encodes ENSIP-10 inner lookup call: text(namehash(fullName), key)
 */
export function encodeTextLookupCalldata(
  fullName: string,
  key: string
): `0x${string}` {
  return encodeFunctionData({
    abi: ensTextLookupAbi,
    functionName: "text",
    args: [namehash(fullName), key],
  });
}
