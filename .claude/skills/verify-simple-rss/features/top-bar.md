# Top bar

- Open the Digest and navigate to another signed-in screen.
- Press `/` outside a field.

## Checks

- **Journey** `verify journey --feature top-bar`
- **Still** `verify sweep --tag bar`
- **Inside the screen** `spec tests/browser/top-bar.spec.ts`
- **Slash** `spec tests/browser/search.spec.ts -g "takes slash focus"`
- **Places and scope** `unit tests/client/shell.test.tsx tests/client/navigation.test.tsx -t "the application shell|the section an open article reads under|the scope a search takes"`
- **Before access is known** `spec tests/browser/loading.spec.ts -g "before the access check answers"`
- **Phone zoom** `spec tests/browser/digest.spec.ts -g "focuses the search line at a size iOS does not zoom"`

## Watch for

Sweep several screens together to compare the bar and the search line. Check the individual links, slash in a dialog, and returning from a search result separately.
