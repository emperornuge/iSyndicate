# Oracle Cloud — account, VM, and firewall setup (human steps)

Everything in this file is done **once, by the account owner**, in the Oracle
Cloud console and over SSH. After this, `deploy/provision.sh` does the rest
and day-to-day operations can be run over SSH by anyone with access.

---

## 1. Create the Always Free account

Sign up at <https://www.oracle.com/cloud/free/>.

- **⚠️ Home region is PERMANENT.** It is chosen at signup, can never be
  changed, and Always Free resources can only be created in the home region.
  If unsure, pick **US East (Ashburn)** — it has the most Always Free ARM
  capacity. (US West (Phoenix) is the other good US choice.)
- A **credit/debit card is required for identity verification only.** Oracle
  places a small temporary authorization hold and reverses it; an Always
  Free account is not charged unless you deliberately upgrade to Pay As You
  Go. Use a real bank card — prepaid/virtual cards are usually rejected.
- Complete the email verification and wait for the "your account is ready"
  email before creating the VM (can take a few minutes).

What you get, always free, in the home region: an Arm VM budget of
2 OCPU / 12 GB RAM, 200 GB block storage total, 10 TB/month egress.

---

## 2. Create the VM

Console → **Compute → Instances → Create instance**:

| Setting | Value |
|---|---|
| Name | `isyndicate` |
| Compartment | (root / default) |
| Image | **Canonical Ubuntu 24.04** (any recent Ubuntu LTS works) |
| Shape | **Ampere A1 (Arm)** → `VM.Standard.A1.Flex`, **2 OCPU / 12 GB RAM** |
| Networking | Default VCN/subnet; **Assign a public IPv4 address: Yes** |
| SSH keys | See below |
| Boot volume | Default (uses part of the 200 GB free storage) |

**SSH key** (required — password login is disabled):
- Console option *"Generate a key pair for me"* → **download the private key**
  and keep it safe (`chmod 600 ~/isyndicate-oci.key` on your machine), **or**
- *"Paste public key"* with your existing `~/.ssh/id_ed25519.pub`.

If the Arm shape is greyed out or "out of capacity": the tenancy is on the
Free Trial for the first 30 days (paid shapes available), or A1 capacity in
that availability domain is exhausted — try another availability domain in
the same region, or retry later. Don't create an oversized shape: since the
June 2026 tier cut, Always Free covers only 2 OCPU / 12 GB total.

After creation, note the instance's **Public IP address** from the instance
details page. You need it for SSH, for the sslip.io hostname (step 4), and
as `PUBLIC_IP` if `provision.sh` can't auto-detect it.

---

## 3. Open ports 80/443 in the cloud firewall (OCI security list)

Traffic to the VM passes **two** firewalls. Both must allow 80/443. This
step is the cloud side; step 4 is the OS side.

Console → **Networking → Virtual Cloud Networks →** (the VCN created with the
instance) **→ Subnets →** (the instance's subnet) **→ Security Lists →
Default Security List → Add Ingress Rules**:

Rule 1:
- Source CIDR: `0.0.0.0/0`
- IP Protocol: **TCP**
- Source Port Range: All
- Destination Port Range: **80**

Rule 2: same, Destination Port Range: **443**

(SSH port 22 is already allowed by the default security list.)

Equivalent alternative: a Network Security Group attached to the instance
with the same two rules. Either mechanism works; don't do both.

---

## 4. Open ports 80/443 in the OS firewall (inside Ubuntu)

Ubuntu images on Oracle ship with restrictive `iptables`: the INPUT chain
ends in a blanket REJECT, so even with the security list open, HTTP/HTTPS
packets are dropped by the VM itself until you add explicit accepts.

**`provision.sh` already does this for you** (idempotently, and persists it
with `netfilter-persistent save`). These are the exact commands it runs —
kept here so you can verify or redo them by hand over SSH
(`ssh -i ~/isyndicate-oci.key ubuntu@<VM_PUBLIC_IP>`):

```bash
# Accept new TCP connections on 80 and 443 (insert ahead of the REJECT rule)
sudo iptables -I INPUT -p tcp --dport 80  -m conntrack --ctstate NEW -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 443 -m conntrack --ctstate NEW -j ACCEPT

# Persist across reboots
sudo netfilter-persistent save

# Verify
sudo iptables -L INPUT -n --line-numbers
curl -I http://<VM_PUBLIC_IP>/        # from your own machine, after deploy
```

(The rules are inserted at the top of the chain; if you add them with `-A`
(append) instead, they land *after* the REJECT rule and silently do nothing.)

If `ufw` is active on the image (usually it is not on Oracle's Ubuntu),
also run `sudo ufw allow 80/tcp && sudo ufw allow 443/tcp`.

---

## 5. Your hostname is automatic: `<VM_PUBLIC_IP>.sslip.io`

No domain purchase and no DNS configuration:

- **sslip.io** is a public wildcard-DNS service: any hostname of the form
  `<IP>.sslip.io` resolves to `<IP>`. Example: if the VM's public IP is
  `129.213.44.17`, then `129.213.44.17.sslip.io` already points at the VM.
  (The dashed form `129-213-44-17.sslip.io` also works.)
- `deploy/Caddyfile` uses exactly that hostname, and Caddy automatically
  gets a **real Let's Encrypt certificate** for it — that's why ports
  80/443 must be open in *both* firewalls before provisioning completes.
- `provision.sh` auto-detects the public IP and substitutes it into the
  installed Caddyfile. If detection fails, run:
  `PUBLIC_IP=<VM_PUBLIC_IP> sudo -E bash deploy/provision.sh`
- Known quirk: Let's Encrypt rate-limits certificates per registered
  domain, and all sslip.io users share that domain's quota. If issuance
  fails, wait an hour and restart Caddy (`sudo systemctl restart caddy`) —
  or switch to a real domain later by changing one line in the Caddyfile.

Final URLs (replace with your real IP):

- Game: `https://<VM_PUBLIC_IP>.sslip.io/`
- Privacy policy (for store listings): `https://<VM_PUBLIC_IP>.sslip.io/privacy`
- Account deletion (for store listings): `https://<VM_PUBLIC_IP>.sslip.io/delete-account`
