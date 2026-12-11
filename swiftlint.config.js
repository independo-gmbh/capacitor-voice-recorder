// SwiftLint config for `pnpm swiftlint`: the Ionic preset, plus exclusions for this repository's layout.
// The preset excludes `example-app`, but the example app lives in `example/`, and `.build/` holds Swift
// Package Manager checkouts and build output.
const ionic = require('@ionic/swiftlint-config');

module.exports = {
  ...ionic,
  excluded: [...ionic.excluded, '${PWD}/example', '${PWD}/.build'],
};
