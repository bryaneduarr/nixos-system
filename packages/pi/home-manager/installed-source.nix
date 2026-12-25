{ lib }:
directory:
lib.fileset.toSource {
  root = directory;
  fileset = lib.fileset.fileFilter (
    file: !(lib.hasSuffix ".test.ts" file.name || lib.hasSuffix ".test-double.ts" file.name)
  ) directory;
}
