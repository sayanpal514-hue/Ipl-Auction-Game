#!/bin/bash
set -e
cd "$(dirname "$0")"
npm install
npm run build -w packages/shared
npm run build -w apps/server
