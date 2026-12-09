import re

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1)

    @field_validator("email")
    @classmethod
    def normalize_and_validate_email(cls, value: str) -> str:
        email = value.strip().lower()

        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
            raise ValueError("Informe um e-mail válido.")

        return email


class AlterarSenhaRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    senha_atual: SecretStr = Field(min_length=1, max_length=4096)
    nova_senha: SecretStr = Field(min_length=8, max_length=128)
    confirmacao: SecretStr = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def validar_senhas(self):
        if self.nova_senha.get_secret_value() != self.confirmacao.get_secret_value():
            raise ValueError("A confirmação deve ser igual à nova senha.")
        if self.senha_atual.get_secret_value() == self.nova_senha.get_secret_value():
            raise ValueError("A nova senha deve ser diferente da atual.")
        return self
