import { parseAbi } from "viem";

// Verified ENSv2 Sepolia deployment (2026-10-01, ensdomains/contracts-v2@07e55a05)
// Source: https://github.com/ensdomains/ens-cli/blob/main/src/lib/contracts.ts
export const ENSV2_SEPOLIA = {
  universalResolver: "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe",
  registrar: "0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3",
  paymentToken: "0x240b0316Df57887DBBE58b586508b19e633a14aa", // MockUSDC on Sepolia
  resolverFactory: "0xDa70306C98E97eCe36F997a21368e53298572991", // VerifiableFactory
  resolverImplementation: "0x115eb53F0c60696633855F90b138178Fb40b2b2C", // PermissionedResolver
  subregistryImplementation: "0x9BD8a88719068D09ecee662f36C0E3856708366a", // UserRegistry
} as const;

// EAC role bitmaps (ensdomains/contracts-v2@07e55a05 PermissionedResolverLib & Registry)
export const EAC_ALL_ROLES = BigInt(
  "0x1111111111111111111111111111111111111111111111111111111111111111"
);
export const ROLE_SET_TEXT = 1n << 4n; // Nybble 1 in PermissionedResolverLib

export const V2_DEFAULT_OWNER_ROLE_BITMAP =
  (1n << 12n) | // ROLE_UNREGISTER
  (1n << 16n) | // ROLE_RENEW
  (1n << 20n) | // ROLE_SET_SUBREGISTRY
  (1n << 24n) | // ROLE_SET_RESOLVER
  ((1n << 12n) << 128n) |
  ((1n << 16n) << 128n) |
  ((1n << 20n) << 128n) |
  ((1n << 24n) << 128n) |
  ((1n << 28n) << 128n); // ROLE_CAN_TRANSFER_ADMIN

export const mockUsdcAbi = parseAbi([
  "function mint(address to, uint256 amount) external",
  "function approve(address spender, uint256 amount) external returns (bool)",
  "function balanceOf(address owner) external view returns (uint256)",
  "function decimals() external view returns (uint8)",
]);

export const ethRegistrarAbi = parseAbi([
  "function isAvailable(string label) external view returns (bool)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) external view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) external pure returns (bytes32)",
  "function commit(bytes32 commitment) external",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) external returns (uint256 tokenId)",
]);

export const verifiableFactoryAbi = parseAbi([
  "function deployProxy(address implementation, uint256 salt, bytes data) external returns (address)",
  "event ProxyDeployed(address indexed sender, address indexed proxyAddress, uint256 salt, address implementation)",
]);

export const userRegistryAbi = parseAbi([
  "function initialize((address account, uint256 roleBitmap)[] grants) external",
  "function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expires) external returns (uint256 tokenId)",
  "function getState(uint256 anyId) external view returns ((uint8 status, uint64 expiry, address latestOwner, uint256 tokenId, uint256 resource))",
]);

export const universalResolverAbi = parseAbi([
  "function findResolver(bytes name) external view returns (address resolver, bytes32 node, uint256 offset)",
]);

export const permissionedResolverAbi = parseAbi([
  "function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls) external",
  "function setText(bytes name, string key, string value) external",
  "function grantSetterRoles(bytes setter, address account) external returns (bool)",
  "function revokeRoles(uint256 resource, uint256 roleBitmap, address account) external returns (bool)",
  "function hasRoles(uint256 resource, uint256 roleBitmap, address account) external view returns (bool)",
  "function decodeSetter(bytes setter) external pure returns (bytes arg, uint256 resource, uint256 roleBitmap)",
  "function resolve(bytes name, bytes data) external view returns (bytes)",
  "error EACUnauthorizedAccountRoles(uint256 resource, uint256 roleBitmap, address account)",
]);

export const ensTextLookupAbi = parseAbi([
  "function text(bytes32 node, string key) external view returns (string)",
]);
