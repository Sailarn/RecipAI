#!/usr/bin/env bash
# Installs the system packages the given Playwright browsers need.
#
# GitHub runners download from Azure's Ubuntu mirror. It is normally fast, but
# on some days it drops to about 100 kB/s, and apt never gives up on a mirror
# that is slow rather than down. So the first try is cut short and the second
# one uses Ubuntu's main archive. Packages that were already downloaded are kept.
set -euo pipefail

FIRST_TRY_LIMIT="${FIRST_TRY_LIMIT:-3m}"
SECOND_TRY_LIMIT="${SECOND_TRY_LIMIT:-5m}"
APT_SOURCES=(/etc/apt/apt-mirrors.txt /etc/apt/sources.list /etc/apt/sources.list.d/*.sources)

node_path="$(command -v node)"

# Root runs the whole command, so that the time limit can also stop apt.
install_packages() {
  local time_limit="$1"
  shift
  sudo timeout --kill-after=10s "$time_limit" \
    "$node_path" node_modules/playwright/cli.js install-deps "$@"
}

leave_azure_mirror() {
  local source_file
  for source_file in "${APT_SOURCES[@]}"; do
    if [ -f "$source_file" ]; then
      sudo sed -i -E 's#https?://azure\.(archive|ports)\.ubuntu\.com#http://\1.ubuntu.com#g' "$source_file"
    fi
  done
}

if install_packages "$FIRST_TRY_LIMIT" "$@"; then
  exit 0
fi

echo "::warning::System packages did not install (time limit $FIRST_TRY_LIMIT), trying again from Ubuntu's main archive."
leave_azure_mirror
# The first try may have been stopped in the middle of unpacking.
sudo dpkg --configure -a

if ! install_packages "$SECOND_TRY_LIMIT" "$@"; then
  echo "::error::System packages for Playwright did not install, also not from Ubuntu's main archive."
  exit 1
fi
