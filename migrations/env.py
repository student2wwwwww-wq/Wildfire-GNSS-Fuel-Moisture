from alembic import context

from app.config import Settings
from app.db import UTCInstant, connect, schema


def render_item(kind, obj, autogen_context):
    if kind == "type" and isinstance(obj, UTCInstant):
        return "sa.DateTime(timezone=True)"
    return False


def managed_object(obj, name, kind, reflected, compare_to):
    # The extension owns spatial_ref_sys. Revision 0001 owns the expression index.
    return (kind, name) not in {
        ("table", "spatial_ref_sys"),
        ("index", "ix_sites_geog"),
    }


engine = connect(Settings().database_url)
with engine.begin() as connection:
    if connection.dialect.name == "postgresql":
        # The PostGIS Docker image also exposes tiger and topology on search_path.
        connection.exec_driver_sql("SET LOCAL search_path TO public")
    context.configure(
        connection=connection,
        target_metadata=schema,
        include_object=managed_object,
        render_item=render_item,
    )
    with context.begin_transaction():
        context.run_migrations()
