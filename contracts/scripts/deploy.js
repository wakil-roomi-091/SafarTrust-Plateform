const { ethers, network } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new Error("No deployer account available. Check PRIVATE_KEY in contracts/.env.");
  }

  const net = await ethers.provider.getNetwork();
  if (net.chainId !== 43113n) {
    throw new Error(
      `Refusing to deploy: expected Avalanche Fuji chainId 43113, got ${net.chainId}`
    );
  }
  console.log("Deploying SafarTrustEscrow...");
  console.log(`Network:  ${network.name} (chainId: ${net.chainId})`);
  console.log(`Deployer: ${deployer.address}`);

  const SafarTrustEscrow = await ethers.getContractFactory("SafarTrustEscrow");
  const escrow = await SafarTrustEscrow.deploy();
  await escrow.waitForDeployment();

  const contractAddress = await escrow.getAddress();
  const deployTx = escrow.deploymentTransaction();
  const txHash = deployTx ? deployTx.hash : "unknown";

  const deployedCode = await ethers.provider.getCode(contractAddress);
  if (!deployedCode || deployedCode === "0x") {
    throw new Error(`Verification failed: no bytecode found at ${contractAddress}`);
  }

  console.log(`Contract Address: ${contractAddress}`);
  console.log(`Deployment Tx:    ${txHash}`);
  console.log(`Bytecode Verified: ${(deployedCode.length - 2) / 2} bytes`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
