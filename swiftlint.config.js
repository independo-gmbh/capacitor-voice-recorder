// SwiftLint config for `pnpm swiftlint`: the Ionic preset, plus exclusions for this repository's layout.
// The preset excludes `example-app`, but the example app lives in `example/`, and `.build/` holds Swift
// Package Manager checkouts and build output.
const ionic = require('@ionic/swiftlint-config');

// `unused_import` only runs under `swiftlint analyze`, so it belongs to the analyzer rules.
const analyzerOnlyRules = ['unused_import'];

module.exports = {
  ...ionic,
  excluded: [...ionic.excluded, '${PWD}/example', '${PWD}/.build'],
  opt_in_rules: ionic.opt_in_rules.filter((rule) => !analyzerOnlyRules.includes(rule)),
  analyzer_rules: analyzerOnlyRules,
};
