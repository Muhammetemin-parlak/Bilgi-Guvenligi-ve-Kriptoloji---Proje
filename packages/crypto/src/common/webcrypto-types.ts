/**
 * WebCrypto tipleri, hem tarayıcı (DOM lib) hem Node (@types/node) ortamında aynı şekilde çözülsün diye
 * `globalThis.crypto.subtle`'ın kendi imzasından türetilir. `CryptoKey` gibi DOM'a özgü global adlar
 * kullanılmaz; çünkü apps/server DOM lib'i olmadan derlenir ve bu paketin kaynağını da tip denetler.
 */
export type SubtleCryptoLike = typeof globalThis.crypto.subtle;

/** `generateKey` / `importKey` çıktısındaki anahtar nesnesi (CryptoKey). */
export type CryptoKeyHandle = Awaited<ReturnType<SubtleCryptoLike["importKey"]>>;
