// Runs one command on the server over SSH and returns what it printed. This repository is public, so the server's
// address and the way into it are in dev/private/ssh_config, on the maintainer's machine alone (see
// docs/devOps/vps/basic-setup.md).

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const PRIVATE_DIR = path.join(__dirname, "../../private");
const SSH_CONFIG = path.join(PRIVATE_DIR, "ssh_config");

function ssh(command, options = {})
{
    if (!fs.existsSync(SSH_CONFIG))
        throw new Error("dev/private/ssh_config is missing, so the server can't be reached: docs/devOps/vps/basic-setup.md says how to make it.");

    // BatchMode fails fast without an agent key instead of prompting; LogLevel=ERROR keeps banners out of the output.
    return execFileSync("ssh",
        ["-F", SSH_CONFIG, "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "-o", "LogLevel=ERROR", "vps", command],
        { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
}

module.exports = { ssh, PRIVATE_DIR };
