import { isSoftwareRenderer } from "./gl";

describe("isSoftwareRenderer", () => {
  it.each([
    [
      "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
      true,
    ],
    ["ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)", true],
    ["Mesa/X.org, llvmpipe (LLVM 15.0.7, 256 bits)", true],
    ["Adreno (TM) 740", false],
    ["ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11)", false],
  ])("says of %s: %s", (name, software) => {
    expect(isSoftwareRenderer(name)).toBe(software);
  });
});
