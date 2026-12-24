# Sets up a new Ubuntu in WSL the way the README says, then checks the app in there as a normal user.
set -eux
export DEBIAN_FRONTEND=noninteractive
apt-get update -q && apt-get install -yq bubblewrap libatomic1 curl git xz-utils
node=$(curl -fsSL https://nodejs.org/dist/latest-v26.x/SHASUMS256.txt | grep -o 'node-v.*-linux-x64.tar.xz')
curl -fsSL "https://nodejs.org/dist/latest-v26.x/$node" | tar -xJ -C /usr/local --strip-components=1
useradd -m -s /bin/bash dev
cp -r . /home/dev/seraphim && chown -R dev /home/dev/seraphim
su - dev -c "cd seraphim && bash .github/check.sh"
