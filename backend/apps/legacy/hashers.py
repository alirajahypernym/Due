"""Passwords carried over from the legacy platform (Go, bcrypt).

A migrated hash is stored as "bcrypt_legacy$<the Go hash>". It verifies with
bcrypt and is upgraded to Argon2 on the person's first successful sign-in
(Django rehashes when the first hasher in PASSWORD_HASHERS differs)."""

import bcrypt
from django.contrib.auth.hashers import BasePasswordHasher, mask_hash
from django.utils.crypto import constant_time_compare


class LegacyBcryptHasher(BasePasswordHasher):
    algorithm = "bcrypt_legacy"

    def salt(self):
        return ""

    def encode(self, password, salt):
        # Never used to create new hashes; Argon2 does that.
        raise NotImplementedError("Legacy hashes are only verified, never created.")

    def decode(self, encoded):
        algorithm, data = encoded.split("$", 1)
        return {"algorithm": algorithm, "hash": data, "salt": None}

    def verify(self, password, encoded):
        algorithm, data = encoded.split("$", 1)
        if algorithm != self.algorithm or not data.startswith("$2"):
            return False
        raw = password.encode()
        if len(raw) > 72:  # Go's bcrypt never stored a longer password
            return False
        try:
            ok = bcrypt.checkpw(raw, data.encode())
        except ValueError:
            return False
        return constant_time_compare(str(ok), "True")

    def safe_summary(self, encoded):
        return {"algorithm": self.algorithm, "hash": mask_hash(self.decode(encoded)["hash"])}

    def must_update(self, encoded):
        return True

    def harden_runtime(self, password, encoded):
        pass
