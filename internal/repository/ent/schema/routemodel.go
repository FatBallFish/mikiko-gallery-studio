package schema

import (
	"entgo.io/ent"
	"entgo.io/ent/dialect/entsql"
	"entgo.io/ent/schema"
	"entgo.io/ent/schema/field"
	"entgo.io/ent/schema/index"
	"github.com/fatballfish/pic-gallery/internal/domain/imagepricing"
)

type RouteModel struct{ ent.Schema }

func (RouteModel) Mixin() []ent.Mixin { return []ent.Mixin{TimeMixin{}, SoftDeleteMixin{}} }

func (RouteModel) Fields() []ent.Field {
	return []ent.Field{
		field.JSON("image_pricing", &imagepricing.Config{}).Optional(),
		field.String("code").MaxLen(64).NotEmpty(),
		field.String("name").MaxLen(128).NotEmpty(),
		field.Text("description").Default(""),
		field.String("visibility").MaxLen(32).Default("hidden"),
		field.String("media_type").MaxLen(16).Default("image"),
		field.Bool("enabled").Default(false),
		field.Int("sort_order").Default(0),
		// Icon presentation: built-in vendor icon key or an admin uploaded
		// SVG document; empty both fall back to the site favicon.
		field.String("icon_key").MaxLen(64).Default(""),
		field.Text("icon_svg").MaxLen(65536).Default(""),
	}
}

func (RouteModel) Indexes() []ent.Index {
	return []ent.Index{
		index.Fields("code").StorageKey("route_model_active_code").Unique().Annotations(entsql.IndexWhere("deleted_at IS NULL")),
		index.Fields("visibility", "enabled"),
		index.Fields("media_type", "enabled"),
	}
}

func (RouteModel) Annotations() []schema.Annotation {
	return []schema.Annotation{entsql.Annotation{Table: "route_models"}}
}
